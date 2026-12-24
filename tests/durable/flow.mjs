import assert from 'node:assert/strict'
import {createServer,request as forward} from 'node:https'
import {readFileSync} from 'node:fs'
import {resolve} from 'node:path'
import {spawn,fork} from 'node:child_process'
import {createInterface} from 'node:readline'
import {once} from 'node:events'
import {X509Certificate,generateKeyPairSync,randomUUID,createHash} from 'node:crypto'
import {PrismaClient} from '@prisma/client'
import bcrypt from 'bcryptjs'
import {request,chromium} from 'playwright'
import {Client,StreamableHTTPClientTransport} from '@modelcontextprotocol/client'
import {createAnalyticsService} from '../../src/lib/analytics/service.ts'
import {PostgresAnalyticsReleaseStore} from '../../src/lib/analytics/releaseStore.ts'
import {summaryOutput} from '../../src/lib/mcp/schemas.mjs'
import {physicalTargetHash,hostedClusterHash} from '../../src/lib/mcp/hostedProfile.mjs'
import {signToken} from '../../src/lib/authToken.ts'
import {budget} from './budget.mjs'
import {scopeOf} from '../../serving/protocol.mjs'
import {crmHandler} from '../../serving/out/crm/index.mjs'
import {start} from '../../serving/out/mcp/index.mjs'
import {digest,nonce,seal} from '../../serving/protocol.mjs'

const root=process.env.FIXTURE_ROOT
assert.match(root,/^\/tmp\/lh-[a-zA-Z0-9]{6}$/)
const read=file=>readFileSync(root+'/'+file,'utf8')
const ca=read('ca.crt')
const cert=name=>({cert:read(name+'.crt'),key:read(name+'.key')})
const db=url=>new PrismaClient({datasourceUrl:url,log:[]})
const crmUrl=user=>'postgresql://'+user+'@localhost:25431/crm_fixture?host='+root+'/socket&connection_limit=2'
const privateUrl=user=>'postgresql://fixture_'+user+':'+read(user).trim()+'@127.0.0.1:25432/private_fixture?sslmode=require&sslaccept=strict&sslcert='+resolve('tests/durable/public-ca.crt')+'&connection_limit=1&pool_timeout=2&connect_timeout=2&socket_timeout=5'
const crm=db(crmUrl('synthetic')),decider=db(crmUrl('fixture_decider'))
const owner=db('postgresql://synthetic@localhost:25432/private_fixture?host='+root+'/ledger&connection_limit=1')
const publisher=db(privateUrl('publisher'))
const issuer='https://127.0.0.1:3443/api/legalhub',resource=issuer+'/mcp'
const crmOrigin='https://localhost:3444',callback='https://127.0.0.1:3445/callback'
const client='fixture-client-a'
const clients=[client,'fixture-client-b'].map(client_id=>({client_id,redirect_uris:[callback],response_types:['code'],grant_types:['authorization_code','refresh_token'],token_endpoint_auth_method:'none'}))
const keypair=()=>generateKeyPairSync('ed25519')
const authorityKeys=keypair(),instanceKeys=keypair()
const servers=[],workers=[],contexts=[]
const context=async()=>{const c=await request.newContext({timeout:10000});contexts.push(c);return c}
const listen=async(s,port)=>{servers.push(s);await new Promise((ok,no)=>s.once('error',no).listen(port,'127.0.0.1',ok))}
let authority
let phase='prepare',active=0,mode='ok',checks=0
const step=name=>{phase=name;console.log('STAGE '+name)}
async function worker(input){
  const child=spawn('sudo',['-n','-u','nobody','/usr/bin/env','-i','PATH=/usr/bin:/bin','HOME=/nonexistent','NEXT_TELEMETRY_DISABLED=1','NODE_ENV=production','NODE_EXTRA_CA_CERTS='+resolve('tests/durable/public-ca.crt'),process.execPath,'tests/durable/worker.mjs'],{stdio:['pipe','pipe','pipe']})
  const lines=createInterface({input:child.stdout})[Symbol.asyncIterator]()
  const exit=once(child,'exit')
  child.stderr.on('data',()=>{})
  const send=message=>child.stdin.write(JSON.stringify(message)+'\n')
  const wait=async prefix=>{
    const timeout=setTimeout(()=>child.stdin.end(),20000)
    try{
      while(true){
        const {value,done}=await lines.next()
        if(done)throw Error('WORKER_EXIT')
        if(value.startsWith('WORKER_REFUSED')){console.log(value);throw Error()}
        if(value.startsWith(prefix))return value
      }
    }finally{clearTimeout(timeout)}
  }
  workers.push({port:input.port,child,exit,send,wait})
  send(input)
  workers.at(-1).pid=(await wait('READY ')).split(' ')[1]
}
async function run(){
  const actors=[]
  for(const n of [10,5]){
    const org=await crm.organization.create({data:{name:'Artificial',slug:randomUUID()}})
    const password=nonce(),email=randomUUID()+'@example.invalid'
    const a=await crm.user.create({data:{organizationId:org.id,role:'admin',name:'Fixture',email,password:await bcrypt.hash(password,4)}})
    const actor={id:a.id,organizationId:org.id,sessionVersion:a.sessionVersion}
    await crm.lead.createMany({data:Array.from({length:n},()=>({organizationId:org.id,fullName:'private-canary',source:'manual',createdAt:new Date('2026-11-10Z')}))})
    await crm.client.create({data:{organizationId:org.id,firstName:'hidden',lastName:'private-canary',createdAt:new Date('2026-11-10Z')}})
    const service=createAnalyticsService(crm,new PostgresAnalyticsReleaseStore(publisher),()=>new Date('2026-12-15T12:00Z'))
    const bundle=summaryOutput.parse(await service.query(actor,{month:'2026-11',metric:'summary'}))
    assert.equal(bundle.metrics.leads_created.value,n)
    assert.equal(bundle.metrics.clients_created.state,'suppressed')
    await publisher.$executeRaw`INSERT INTO analytics_private."Release" (organization,month,payload) VALUES (${org.id},'synthetic-projection-v2',${JSON.stringify(bundle)}::jsonb)`
    actors.push({actor,password,email,bundle})
  }
  const {actor,bundle}=actors[0],{id,organizationId}=actor
  const email=randomUUID()+'@example.invalid',password=nonce()
  const other=await crm.user.create({data:{organizationId,role:'admin',name:'Other',email,password:await bcrypt.hash(password,4)}})
  const sibling={email,password,actor:{id:other.id,organizationId,sessionVersion:other.sessionVersion}}
  await publisher.$disconnect()
  await owner.$executeRawUnsafe('ALTER ROLE fixture_publisher NOLOGIN')
  const config={crmOrigin,callbacks:clients.map(()=>callback),enabled:true,pin:{id,organizationId},issuer,clients:clients.map(c=>c.client_id),consent:nonce(),release:digest(['synthetic',organizationId,bundle])}
  await owner.$executeRaw`INSERT INTO mcp_private."Organization" (organization,enabled,consent_actor,consent_version,consent_reference,consent_at) VALUES (${organizationId},true,${id},'aggregate-v1',${config.consent},now())`
  const [p]=await owner.$queryRaw`SELECT current_database() AS name,oid::text AS oid,(SELECT system_identifier::text FROM pg_control_system()) AS cluster,current_setting('max_connections')::int AS maximum,current_setting('superuser_reserved_connections')::int+COALESCE(current_setting('reserved_connections',true),'0')::int AS reserved FROM pg_database WHERE datname=current_database()`
  const attestation={privateRole:'fixture_runtime',profile:{publisher:{role:'fixture_publisher'},private:{role:'fixture_runtime',targetHash:physicalTargetHash(p.name,p.oid,p.cluster)},capacity:{privateRoleLimit:2,privateServerMaxConnections:p.maximum,privateReservedConnections:p.reserved,privateClusterHash:hostedClusterHash(p.cluster)}}}
  await owner.$disconnect()
  await crm.$disconnect()
  step('crm-authority')
  for(const off of [crmHandler(null,{}),start({}).serve]){
    let status
    off({},{writeHead:n=>status=n,end(){}})
    assert.equal(status,404)
  }
  process.env.JWT_SECRET=nonce()
  const gate=await budget()
  servers.push(gate.server)
  async function stopAuthority(){
    const done=once(authority,'exit')
    authority.send({op:'stop'})
    await done
    authority=null
  }
  async function control(message){
    const ready=once(authority,'message')
    authority.send(message)
    assert.equal((await ready)[0],'ready')
  }
  async function restart(){
    if(authority)await stopAuthority()
    authority=fork('tests/durable/authority.mjs',[],{env:{NODE_ENV:'production'},silent:true})
    authority.on('message',m=>{if(m==='decision')checks++})
    await control({endpoint:cert('authority'),secret:process.env.JWT_SECRET,url:crmUrl('fixture_decider'),input:{
      config,signing:authorityKeys.privateKey.export({type:'pkcs8',format:'pem'}),
      peer:instanceKeys.publicKey.export({type:'spki',format:'pem'})}})
  }
  await restart()
  const jwk=generateKeyPairSync('rsa',{modulusLength:2048}).privateKey.export({format:'jwk'})
  Object.assign(jwk,{kid:randomUUID(),alg:'RS256',use:'sig'})
  const boot={config,attestation,privateUrl:privateUrl('runtime').replace(':25432/',':25433/'),cookies:[nonce()],encryption:Buffer.from(nonce(),'hex').toString('base64'),
    jwks:{keys:[jwk]},tls:{ca},endpoint:cert('gateway'),
    signing:instanceKeys.privateKey.export({type:'pkcs8',format:'pem'}),authority:authorityKeys.publicKey.export({type:'spki',format:'pem'})}
  step('independent-artifacts')
  for(const port of [3451,3452,3453])await worker({...boot,port})
  assert.notEqual(workers[0].pid,workers[1].pid)
  const hits=new Set()
  await listen(createServer(cert('gateway'),(req,res)=>{
    // Cookies ignore ports. Keep CRM sessions outside both MCP workers.
    if(/(__Host-crm|auth-token|legalhub-mcp-session)=/.test(req.headers.cookie||'')){
      res.writeHead(403);res.end();return
    }
    const index=Number(req.headers['x-test-worker']??active)
    delete req.headers['x-test-worker']
    const upstream=forward({hostname:'127.0.0.1',port:workers[index].port,method:req.method,path:req.url,headers:req.headers,ca,...cert('proxy'),agent:false},r=>{
      if(r.headers['x-synthetic-next']!==workers[index].pid){res.writeHead(502);res.end();r.resume();return}
      hits.add(index)
      res.writeHead(r.statusCode,r.headers);r.pipe(res)
    })
    upstream.on('error',()=>{res.writeHead(503);res.end()})
    req.pipe(upstream)
  }),3443)

  step('login')
  async function login(person){
    const c=await context()
    const user=await decider.user.findUnique({where:{email:person.email},select:{id:true,organizationId:true,sessionVersion:true,password:true}})
    assert.ok(await bcrypt.compare(person.password,user.password))
    const token=await signToken(person.actor)
    return async uid=>{
      const url=crmOrigin+'/bridge?'+new URLSearchParams({client,uid})
      const headers={cookie:'auth-token='+token}
      const get=await c.get(url,{headers,maxRedirects:0})
      if(get.status()!==200)return get
      const csrf=(await get.text()).match(/name="csrf" value="([^"]+)"/)[1]
      assert.equal((await c.post(url,{headers,form:{csrf,allow:'yes'},maxRedirects:0})).status(),403)
      return c.post(url,{headers:{...headers,origin:crmOrigin},form:{csrf,allow:'yes'},maxRedirects:0})
    }
  }
  const decision=await login(actors[0]),foreign=await login(actors[1])
  assert.equal((await foreign(nonce())).status(),403)
  const unapproved=await login(sibling)
  assert.equal((await unapproved(nonce())).status(),403)
  assert.throws(()=>start({...boot,authority:instanceKeys.publicKey.export({type:'spki',format:'pem'})}))
  await decider.$disconnect()
  const http=await context()
  assert.equal((await http.post(crmOrigin+'/decision',{data:'unsigned'})).status(),403)
  assert.equal((await http.get(issuer+'/bridge')).status(),200)
  assert.equal((await http.get(issuer+'/bridge',{headers:{cookie:'auth-token=blocked'}})).status(),403)
  const exchange=form=>http.post(issuer+'/oauth/token',{form:{...form,client_id:client,resource}})
  async function authorize(){
    const c=await context(),verifier=nonce(),state=nonce()
    const params=new URLSearchParams({response_type:'code',client_id:client,redirect_uri:callback,scope:'analytics:read offline_access',resource,code_challenge:createHash('sha256').update(verifier).digest('base64url'),code_challenge_method:'S256',state})
    const start=await c.get(issuer+'/oauth/authorize?'+params,{maxRedirects:0})
    if(start.status()!==303){
      const reason=await start.json().catch(()=>({}))
      console.log('HANDSHAKE',start.status(),['REQUEST_UNAVAILABLE','server_error','invalid_request'].includes(reason.error)?reason.error:'other')
    }
    assert.equal(start.status(),303)
    const url=new URL(start.headers().location,issuer),uid=url.pathname.split('/').pop()
    assert.equal(url.origin,new URL(issuer).origin)
    const handoff=await c.get(url.href,{maxRedirects:0})
    assert.equal(handoff.status(),303)
    assert.equal(handoff.headers().location,crmOrigin+'/bridge?'+new URLSearchParams({uid,client}))
    const answer=await decision(uid)
    assert.equal(answer.status(),303)
    const fragment=new URL(answer.headers().location)
    assert.equal(fragment.origin,new URL(issuer).origin)
    const [bound,ticket,approval]=fragment.hash.slice(1).split('.')
    assert.equal(bound,uid)
    const view=(index=active)=>c.get(url.href,{headers:{'x-pilot-ticket':ticket,'x-test-worker':String(index)},maxRedirects:0})
    const pages=await Promise.all([view(0),view(1)])
    assert.deepEqual(pages.map(r=>r.status()).sort(),[200,403])
    const page=pages.find(r=>r.status()===200)
    assert.equal(page.status(),200)
    const html=await page.text()
    assert.match(html,/SYNTHETIC ONLY/)
    assert.equal((await view()).status(),403)
    const csrf=html.match(/name="csrf" value="([^"]+)"/)[1]
    active=1-active
    const post=await c.post(url.href,{headers:{origin:url.origin},form:{ticket:approval,csrf,decision:'allow'},maxRedirects:0})
    assert.equal(post.status(),303)
    const resume=await c.get(new URL(post.headers().location,issuer).href,{maxRedirects:0})
    assert.equal(resume.status(),303)
    const end=new URL(resume.headers().location)
    assert.equal(end.origin,new URL(callback).origin)
    assert.equal(end.searchParams.get('state'),state)
    const r=await exchange({grant_type:'authorization_code',code:end.searchParams.get('code'),redirect_uri:callback,code_verifier:verifier})
    assert.equal(r.status(),200)
    const tokens=await r.json()
    assert.ok(tokens.access_token&&tokens.refresh_token)
    return tokens
  }
  const refresh=t=>exchange({grant_type:'refresh_token',refresh_token:t.refresh_token})
  const raw=t=>http.post(resource,{headers:{authorization:'Bearer '+t.access_token},data:{jsonrpc:'2.0',method:'initialize',id:1}})
  async function tool(t,name='analytics_summary'){
    const sdk=new Client({name:'split-synthetic',version:'1'})
    try{
      await sdk.connect(new StreamableHTTPClientTransport(new URL(resource),{requestInit:{headers:{Authorization:'Bearer '+t.access_token}},fetch:(url,init)=>fetch(url,{...init,signal:AbortSignal.timeout(12000)})}))
      return await sdk.callTool({name,arguments:name==='analytics_catalog'?{}:{month:'2026-11',metric:'summary'}})
    }finally{await sdk.close()}
  }
  step('consent-exchange')
  const bad=new URLSearchParams({response_type:'code',client_id:client,redirect_uri:callback+'/other',scope:'analytics:read',resource,code_challenge:'a'.repeat(43),code_challenge_method:'S256'})
  assert.equal((await http.get(issuer+'/oauth/authorize?'+bad,{maxRedirects:0})).status(),400)
  const original=await authorize()
  step('overlap')
  async function stop(w){
    w.send({op:'stop'})
    assert.equal((await w.exit)[0],0)
  }
  async function overflow(index){
    active=index
    const time=Date.now()
    const result=await http.get(issuer+'/.well-known/oauth-protected-resource',{headers:{'x-test-worker':String(index)}})
    assert.equal(result.status(),503)
    assert.ok(Date.now()-time<6000)
    assert.equal(gate.stats().open,2)
  }
  await gate.expect(2)
  await worker({...boot,port:3454,revision:2})
  await Promise.all([overflow(2),overflow(3)])
  assert.ok(gate.stats().refused>=2)
  const packet=seal({scope:scopeOf(config),nonce:nonce(),client,time:Date.now(),phase:'grant',
    version:actor.sessionVersion,handle:nonce(),binding:nonce()},instanceKeys.privateKey)
  const replay=()=>http.post(crmOrigin+'/decision',{data:packet})
  assert.equal((await replay()).status(),200)
  await restart()
  assert.equal((await replay()).status(),403)
  await stop(workers[0])
  await gate.expect(1)
  active=3
  const recovered=await http.get(issuer+'/.well-known/oauth-protected-resource')
  assert.equal(recovered.status(),200)
  assert.equal((await recovered.json()).resource,resource)
  const third=workers[2]
  workers[0]=workers[3]
  workers.length=2
  await stop(workers[1])
  workers[1]=third
  active=1
  const wrong=await http.post(issuer+'/oauth/token',{form:{client_id:client,resource:resource+'/other',grant_type:'refresh_token',refresh_token:original.refresh_token}})
  assert.equal(wrong.status(),400)
  const before=checks
  const rotation=await refresh(original)
  assert.equal(rotation.status(),200)
  assert.ok(checks>before)
  const grant=await rotation.json()
  step('tools')
  active=0
  assert.match((await tool(grant,'analytics_catalog')).structuredContent.dataSource,/SYNTHETIC ONLY/)
  active=1
  const out=(await tool(grant)).structuredContent
  assert.equal(out.metrics.leads_created.value,10)
  assert.equal(out.metrics.clients_created.state,'suppressed')
  assert.equal(out.asOf,bundle.asOf)
  assert.equal(out.month,'2026-11')
  assert.match(out.dataSource,/SYNTHETIC ONLY/)
  assert.doesNotMatch(JSON.stringify(out),/private-canary|example.invalid/)
  assert.equal(hits.size,4)
  for(mode of ['replay','expired']){
    await control({mode})
    assert.equal((await raw(grant)).status(),401)
  }
  await control({mode:'ok'})
  step('serialization')
  const [a,b]=workers
  a.send({op:'block'})
  await a.wait('LOCKED')
  const blocked=await tool(grant)
  assert.equal(blocked.isError,true)
  assert.equal(blocked.structuredContent,undefined)
  await a.wait('DONE')
  assert.equal((await tool(grant)).structuredContent.metrics.leads_created.value,10)
  a.send({op:'probe'})
  assert.equal(await a.wait('POOL '),'POOL 2 1')
  await a.wait('DONE')
  step('revocation')
  a.send({op:'revoke'})
  await a.wait('DONE')
  assert.equal((await raw(grant)).status(),401)
  assert.equal((await refresh(grant)).status(),400)
  const next=await authorize()
  await restart()
  await stop(workers[active])
  await worker({...boot,port:3455,revision:2})
  workers[active]=workers.pop()
  assert.equal((await raw(grant)).status(),401)
  assert.equal((await tool(next)).structuredContent.metrics.leads_created.value,10)
  await crm.user.update({where:{id},data:{restrictedAccess:true}})
  assert.equal((await raw(next)).status(),401)
  await crm.user.update({where:{id},data:{restrictedAccess:false}})
  await crm.$disconnect()
  step('browser')
  const pins=['gateway','authority'].map(name=>createHash('sha256').update(
    new X509Certificate(cert(name).cert).publicKey.export({format:'der',type:'spki'})).digest('base64'))
  await listen(createServer(cert('gateway'),(_req,res)=>{res.setHeader('Content-Type','text/plain');res.end('complete')}),3445)
  const browser=await chromium.launch({channel:'chrome',args:['--disable-background-networking',
    '--ignore-certificate-errors-spki-list='+pins.join(',')]})
  try{
    const page=await browser.newPage()
    page.setDefaultTimeout(7500)
    const verifier=nonce(),state=nonce()
    await page.context().addCookies([{name:'auth-token',value:await signToken(actor),url:crmOrigin,secure:true,httpOnly:true,sameSite:'Lax'}])
    await page.route('**/*',route=>{
      const u=new URL(route.request().url())
      if(u.origin+u.pathname===callback)return route.fulfill({body:'complete',contentType:'text/plain'})
      if(![new URL(issuer).origin,crmOrigin].includes(u.origin))return route.abort()
      return route.continue()
    })
    const params=new URLSearchParams({response_type:'code',client_id:client,redirect_uri:callback,scope:'analytics:read offline_access',resource,code_challenge:createHash('sha256').update(verifier).digest('base64url'),code_challenge_method:'S256',state})
    await page.goto(issuer+'/oauth/authorize?'+params)
    step('browser-crm')
    await page.getByText('Continue',{exact:true}).click()
    step('browser-mcp')
    await page.getByText('Allow analytics access',{exact:true}).click()
    await page.waitForURL(callback+'?**')
    const result=new URL(page.url())
    assert.equal(result.searchParams.get('state'),state)
    const issued=await exchange({grant_type:'authorization_code',code:result.searchParams.get('code'),redirect_uri:callback,code_verifier:verifier})
    assert.equal(issued.status(),200)
    console.log('BROWSER_PASS')
  }finally{await browser.close()}
  step('outage')
  await stopAuthority()
  assert.equal((await raw(next)).status(),401)
  assert.equal((await refresh(next)).status(),400)
  for(const w of workers)w.send({op:'stop'})
  for(const w of workers)assert.equal((await w.exit)[0],0)
  step('journal')
  const [stats]=await owner.$queryRaw`SELECT count(*)::int AS n FROM pg_stat_activity WHERE usename IN ('fixture_runtime','fixture_publisher')`
  assert.equal(stats.n,0)
  const journal=await owner.$queryRaw`SELECT tool,outcome FROM mcp_private."Journal"`
  assert.equal(journal.filter(r=>r.tool==='analytics_summary'&&r.outcome==='allowed').length,3)
  assert.equal(journal.filter(r=>r.tool==='analytics_catalog'&&r.outcome==='allowed').length,1)
  assert.ok(journal.some(r=>r.tool==='analytics_summary'&&r.outcome==='denied'))
  await gate.expect(0)
  assert.equal(gate.stats().peak,2)
  assert.equal(gate.stats().clients,0)
  console.log('DURABLE_PASS',JSON.stringify(gate.stats()))
}
try{await run()}catch(error){
  const site=String(error.stack).split('\n').find(line=>line.includes('flow.mjs:'))?.match(/flow\.mjs:\d+/)?.[0]
  console.log('REFUSED',phase,site,error.constructor.name,Number.isInteger(error.actual)?error.actual:'',/^P\d{4}$/.test(error.code)?error.code:'')
  process.exitCode=1
}finally{
  authority?.kill()
  for(const w of workers)w.child.stdin.end()
  for(const server of servers){server.closeAllConnections?.();server.close()}
  await Promise.allSettled(contexts.map(c=>c.dispose()))
  await Promise.allSettled([crm,decider,publisher,owner].map(c=>c.$disconnect()))
}
