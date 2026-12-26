import {sessionPool} from '../serving/session-pool.mjs'
import {protectedTransaction} from '../serving/ledger.mjs'
import {EventEmitter} from 'node:events'
import privateDriver from '../serving/generated-private/index.js'
import {test} from 'node:test'
import assert from 'node:assert/strict'
import {createServer} from 'node:https'
import {mkdtempSync,readFileSync,unlinkSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {setDefaultResultOrder} from 'node:dns'
import {setDefaultCACertificates} from 'node:tls'
import {createHash,generateKeyPairSync,randomBytes,randomUUID} from 'node:crypto'
import {execFileSync} from 'node:child_process'
import {PrismaClient} from '@prisma/client'
import {chromium} from 'playwright'
import {Client,StreamableHTTPClientTransport} from '@modelcontextprotocol/client'
import {bridge} from '../serving/mcp.mjs'
import {tenantServer} from '../serving/tenant-mcp.mjs'
import {launch} from '../serving/entry-routes.mjs'
import {trusted} from '../serving/protocol.mjs'
import {clients,prefix,route} from '../serving/tenant-protocol.mjs'
import {tenantAdmission,tenantAdmitted,tenantConsent,tenantManagement,tenantDecision} from '../serving/out/tenantBridge.mjs'
import {signToken} from '../src/lib/authToken.ts'
import {targetUrls} from './app.mjs'

const random=()=>randomBytes(48).toString('base64url')
const keys=()=>generateKeyPairSync('ed25519',{publicKeyEncoding:{type:'spki',format:'pem'},privateKeyEncoding:{type:'pkcs8',format:'pem'}})
test('signed CRM bridge and hosted organizations issuer with working durable grants',async t=>{
  assert.ok(!process.env.VERCEL)
  const urls=targetUrls()
  const db=new PrismaClient({datasourceUrl:urls.crm}),ledger=new PrismaClient({datasourceUrl:urls.ledger})
  const dir=mkdtempSync(join(tmpdir(),'tenant-tls-')),key=join(dir,'key.pem'),cert=join(dir,'cert.pem')
  execFileSync(process.env.QA_OPENSSL||'openssl',['req','-x509','-newkey','rsa:2048','-nodes','-keyout',key,'-out',cert,
    '-days','1','-subj','/CN=localhost','-addext','subjectAltName=DNS:localhost,IP:127.0.0.1'],{stdio:'ignore'})
  const tls={key:readFileSync(key),cert:readFileSync(cert)}
  unlinkSync(key);unlinkSync(cert)
  setDefaultResultOrder('ipv4first')
  setDefaultCACertificates([tls.cert.toString()])
  const servers=[]
  let browser,serve
  t.after(async()=>{
    await browser?.close()
    for(const s of servers){s.closeAllConnections();s.close()}
    await db.$disconnect();await ledger.$disconnect()
  })
  async function listen(handler,host='127.0.0.1'){
    const s=createServer(tls,handler)
    servers.push(s)
    await new Promise(resolve=>s.listen(0,'127.0.0.1',resolve))
    return 'https://'+host+':'+s.address().port
  }
  const callback=await listen((_req,res)=>{res.setHeader('content-type','text/html');res.end('<h1>Callback</h1>')})
  const crmOrigin=await listen(async(req,res)=>{
    try{
      const data=[]
      for await(const part of req)data.push(part)
      const request=new Request(crmOrigin+req.url,{headers:req.headers,method:req.method,body:data.length?Buffer.concat(data):undefined})
      const handler=req.url==='/api/tenant-control'?tenantManagement:req.url===route+'?tenant=1'?tenantDecision:tenantConsent
      const result=await handler(request,db)
      res.writeHead(result.status,Object.fromEntries(result.headers))
      res.end(Buffer.from(await result.arrayBuffer()))
    }catch{res.writeHead(500);res.end()}
  },'localhost')
  const origin=await listen((req,res)=>serve(req,res)),issuer=origin+prefix,resource=issuer+'/mcp'
  const crm=keys(),mcp=keys()
  const callbacks=[callback+'/one',callback+'/two']
  const config={enabled:true,pilot:'TestRezidents',pin:{id:2147483646,organizationId:'reserved-pilot'},
    crmOrigin,authorityOrigin:'https://example.invalid',issuer:origin+'/api/legalhub',clients:['pilot-A','pilot-B'],
    release:'1'.repeat(64),consent:'qa',callbacks}
  const signing=generateKeyPairSync('rsa',{modulusLength:2048}).privateKey.export({format:'jwk'})
  const input={config:{...config,tenantAccess:{enabled:true,peer:crm.publicKey}},signing:mcp.privateKey,
    jwks:{keys:[{...signing,kid:randomUUID(),alg:'RS256',use:'sig'}]},cookies:[random()],encryption:randomBytes(32).toString('base64')}
  const listener=Promise.withResolvers()
  let stream
  const sessions=sessionPool({async $disconnect(){
    await ledger.$disconnect()
    if(stream)listener.resolve(!stream.destroyed&&!stream.writableEnded)
  }})
  const boot=()=>{
    const handler=launch('mcp',tenantServer(input,ledger,req=>trusted(req,issuer),bridge))
    return (req,res)=>sessions.request(res,()=>{
      res.once('legalhub:mcp-get-ready',()=>{stream=res})
      return handler(req,res)
    })
  }
  serve=boot()
  process.env.BRIDGE_CONFIG=JSON.stringify({config,signing:crm.privateKey,tenantAccess:{enabled:true,peer:mcp.publicKey}})
  process.env.MCP_BRIDGE_ENABLED='true'
  process.env.JWT_SECRET=random()
  const registration=await fetch(origin+'/.well-known/oauth-protected-resource'+prefix+'/mcp')
  assert.equal((await registration.json()).resource,resource)
  const discovery=await fetch(origin+'/.well-known/oauth-authorization-server'+prefix)
  assert.equal((await discovery.json()).issuer,issuer)
  const org=await db.organization.create({data:{name:'Example',slug:'tenant-sandbox-'+randomUUID()}})
  const user=await db.user.create({data:{organizationId:org.id,role:'admin',name:'QA',email:randomUUID()+'@example.invalid',password:'!disabled!'}})
  const pin={id:user.id,organizationId:org.id,reference:'consent-'+randomUUID()}
  const other=await db.organization.create({data:{name:'Other',slug:randomUUID()}})
  await db.lead.createMany({data:[org,other,other].map(o=>({organizationId:o.id,source:'manual'}))})
  assert.equal(await tenantAdmitted(org.id),null)
  await assert.rejects(tenantAdmission({...config.pin,reference:pin.reference},true))
  assert.equal(await tenantAdmission(pin,true),true)
  await assert.rejects(tenantAdmission(pin,true))
  await assert.rejects(tenantAdmission({...pin,reference:'consent-foreign'},false))
  assert.deepEqual(await tenantAdmitted(org.id),pin)
  browser=await chromium.launch()
  const ctx=await browser.newContext({ignoreHTTPSErrors:true}),page=await ctx.newPage()
  const token=await signToken({id:user.id,organizationId:org.id,role:'admin',sessionVersion:0})
  await ctx.addCookies([{name:'auth-token',value:token,url:crmOrigin,httpOnly:true,secure:true,sameSite:'Lax'}])
  page.setDefaultTimeout(30000)
  page.on('response',r=>{if(r.status()>=400)console.log('QA HTTP',r.status(),new URL(r.url()).pathname.split('/').slice(0,5).join('/'))})
  const manage=crmOrigin+'/api/tenant-control'
  const status=async i=>{
    const r=await ctx.request.get(manage)
    assert.equal(r.status(),200)
    return (await r.json()).items[i]
  }
  const choose=async(i,mode)=>{
    const {csrf,client}=await status(i)
    const result=await ctx.request.post(manage,{headers:{origin:crmOrigin},form:{mode,csrf,client}})
    assert.equal(result.status(),204)
  }
  async function connect(i){
    const redirect_uri=callbacks[i],client_id=[...clients.keys()][i]
    const code_verifier=random(),state=randomUUID()
    const params=new URLSearchParams({response_type:'code',client_id,redirect_uri,scope:i?'analytics:read crm.current:read offline_access':'openid offline_access analytics:read crm.current:read',
      resource,state,code_challenge:createHash('sha256').update(code_verifier).digest('base64url'),code_challenge_method:'S256'})
    const response=await page.goto(issuer+'/oauth/authorize?'+params)
    assert.equal(response.status(),200,'authorization start')
    await page.locator('button[name="allow"]').click()
    await page.locator('button[value="allow"]').waitFor()
    const notice=await page.locator('body').innerText()
    assert.match(notice,/данные указанной организации «Example»/)
    assert.doesNotMatch(notice,/synthetic|вымышленные/i)
    assert.equal(notice.includes('малых выборок'),i===0)
    await page.locator('button[value="'+(i?'allow':'current')+'"]').click()
    await page.locator('h1',{hasText:'Callback'}).waitFor()
    const u=new URL(page.url())
    assert.ok(u.origin+u.pathname===redirect_uri)
    assert.equal(u.searchParams.get('state'),state)
    const r=await ctx.request.post(issuer+'/oauth/token',{form:{client_id,redirect_uri,grant_type:'authorization_code',
      code:u.searchParams.get('code'),code_verifier,resource}})
    assert.equal(r.status(),200,'OAuth code exchange')
    const t=await r.json()
    assert.ok(t.refresh_token&&t.access_token)
    return {...t,client_id}
  }
  async function call(t,name,args){
    const sdk=new Client({name:'hosted-local',version:'1'})
    try{
      await sdk.connect(new StreamableHTTPClientTransport(new URL(resource),{requestInit:{headers:{Authorization:'Bearer '+t.access_token}}}))
      return await sdk.callTool({name,arguments:args})
    }finally{await sdk.close()}
  }
  const refresh=t=>ctx.request.post(issuer+'/oauth/token',{form:{grant_type:'refresh_token',client_id:t.client_id,resource,refresh_token:t.refresh_token}})
  await choose(0,'current')
  await choose(1,'reports')
  const a=await connect(0),b=await connect(1)
  const abort=new AbortController()
  const listenRequest=fetch(resource,{headers:{Authorization:'Bearer '+a.access_token,Accept:'text/event-stream'},
    signal:abort.signal}).catch(()=>null)
  try{
    const timeout=AbortSignal.timeout(15000)
    assert.equal(await Promise.race([listener.promise,new Promise(resolve=>timeout.onabort=()=>resolve(false))]),true)
    console.log('TENANT_GET_IDLE_PASS connection returned with stream still open')
  }finally{abort.abort();await listenRequest;stream=null}
  assert.equal((await status(0)).granted,'current')
  assert.equal((await status(1)).granted,'reports')
  assert.equal((await call(b,'crm_query',{domain:'leads'})).isError,true)
  const month=new Date();month.setUTCDate(1);month.setUTCMonth(month.getUTCMonth()-1)
  const report=await call(b,'analytics_summary',{month:month.toISOString().slice(0,7)})
  assert.equal(report.structuredContent?.privacy.minimumCell,5)
  const first=await call(a,'crm_query',{domain:'leads',groupBy:'source'})
  assert.equal(first.structuredContent?.dataSource,'LegalHub - current organization CRM')
  assert.equal(report.structuredContent?.dataSource,'LegalHub - immutable organization reports')
  assert.equal(first.structuredContent?.total.count,1)
  await db.lead.create({data:{organizationId:org.id,source:'facebook_lead_ads'}})
  assert.equal((await call(a,'crm_query',{domain:'leads'})).structuredContent.total.count,2)
  serve=boot()
  const r=await refresh(a)
  assert.equal(r.status(),200)
  const rotated=await r.json()
  assert.equal((await call(rotated,'crm_query',{domain:'leads'})).structuredContent.total.count,2)
  await choose(0,'off')
  await assert.rejects(call(rotated,'crm_query',{domain:'leads'}))
  assert.equal((await call(b,'crm_help',{lang:'ru'})).structuredContent.kind,'product_guide')
  assert.equal(await tenantAdmission(pin,false),true)
  assert.equal(await tenantAdmitted(org.id),null)
  await assert.rejects(call(b,'crm_help',{lang:'ru'}))
  assert.notEqual((await refresh(b)).status(),200)
  console.log('TENANT_HOSTED_PASS signed admission OAuth dynamic CRM immutable reports refresh restart revoke')
})

test('two actual private driver sessions release both backends and reconnect',async t=>{
  assert.ok(!process.env.VERCEL)
  const {ledger}=targetUrls()
  const observer=new PrismaClient({datasourceUrl:ledger})
  const clients=[0,1].map(()=>new privateDriver.PrismaClient({datasourceUrl:ledger+'?connection_limit=1'}))
  t.after(()=>Promise.all([observer,...clients].map(c=>c.$disconnect())))
  const pools=clients.map(sessionPool)
  const query=db=>protectedTransaction(db,tx=>tx.$queryRawUnsafe('SELECT pg_backend_pid() AS id'))
  const admitted=[Promise.withResolvers(),Promise.withResolvers()]
  const responses=[new EventEmitter(),new EventEmitter()]
  const pending=pools.map((pool,i)=>pool.request(responses[i],async db=>{
    const [row]=await query(db)
    admitted[i].resolve(row.id)
  }))
  const ids=await Promise.all(admitted.map((d,i)=>Promise.race([d.promise,pending[i]])))
  assert.notEqual(ids[0],ids[1])
  async function live(expected){
    for(let i=0;i<80;i++){
      const [row]=await observer.$queryRaw`SELECT count(*)::int AS n FROM pg_stat_activity
        WHERE pid IN (${ids[0]},${ids[1]}) AND datname=current_database()`
      if(row.n===expected)return
      await new Promise(resolve=>setTimeout(resolve,25))
    }
    assert.fail('Unexpected number of retained PostgreSQL sessions')
  }
  await live(2)
  responses[0].emit('finish')
  await pending[0]
  await live(1)
  responses[1].emit('close')
  await pending[1]
  await live(0)
  await pools[0].request(responses[0],async db=>{
    const [row]=await query(db)
    assert.ok(!ids.includes(row.id))
    ids[0]=row.id
    responses[0].emit('finish')
  })
  await live(0)
  console.log('TENANT_SESSION_PASS backends 2 -> 1 -> 0 reconnect -> 0')
})
