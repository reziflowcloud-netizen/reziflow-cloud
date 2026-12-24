import assert from 'node:assert/strict'
import {createServer,request as forward} from 'node:https'
import {readFileSync} from 'node:fs'
import {resolve} from 'node:path'
import {spawn} from 'node:child_process'
import {createInterface} from 'node:readline'
import {once} from 'node:events'
import {generateKeyPairSync,randomUUID,createHash} from 'node:crypto'
import {PrismaClient} from '@prisma/client'
import bcrypt from 'bcryptjs'
import {request} from 'playwright'
import {Client,StreamableHTTPClientTransport} from '@modelcontextprotocol/client'
import {createAnalyticsService} from '../../src/lib/analytics/service.ts'
import {PostgresAnalyticsReleaseStore} from '../../src/lib/analytics/releaseStore.ts'
import {summaryOutput} from '../../src/lib/mcp/schemas.mjs'
import {physicalTargetHash,hostedClusterHash} from '../../src/lib/mcp/hostedProfile.mjs'
import {syntheticAuthority} from '../../scripts/security/pilot-authority.mjs'
import {digest,nonce,seal} from '../../scripts/security/pilot-decision.mjs'

const root=process.env.FIXTURE_ROOT
assert.match(root,/^\/tmp\/lh-[a-zA-Z0-9]{6}$/)
const read=file=>readFileSync(root+'/'+file,'utf8')
const ca=read('ca.crt')
const cert=name=>({cert:read(name+'.crt'),key:read(name+'.key')})
const db=url=>new PrismaClient({datasourceUrl:url,log:[]})
const crmUrl=user=>'postgresql://'+user+'@localhost:25431/crm_fixture?host='+root+'/socket&connection_limit=2'
const privateUrl=user=>'postgresql://fixture_'+user+':'+read(user).trim()+'@127.0.0.1:25432/private_fixture?sslmode=require&sslaccept=strict&sslcert='+resolve('tests/split/public-ca.crt')+'&connection_limit=1&pool_timeout=2&connect_timeout=2&socket_timeout=5'
const crm=db(crmUrl('synthetic')),decider=db(crmUrl('fixture_decider'))
const owner=db('postgresql://synthetic@localhost:25432/private_fixture?host='+root+'/ledger&connection_limit=1')
const publisher=db(privateUrl('publisher'))
const issuer='https://127.0.0.1:3443/api/legalhub',resource=issuer+'/mcp'
const crmOrigin='https://127.0.0.1:3444',callback='https://127.0.0.1:3445/callback'
const client='fixture-client-a'
const clients=[client,'fixture-client-b'].map(client_id=>({client_id,redirect_uris:[callback],response_types:['code'],grant_types:['authorization_code','refresh_token'],token_endpoint_auth_method:'none'}))
const keypair=()=>generateKeyPairSync('ed25519')
const authorityKeys=keypair(),instanceKeys=keypair()
const servers=[],workers=[],contexts=[]
const context=async()=>{const c=await request.newContext({timeout:10000});contexts.push(c);return c}
const listen=async(s,port)=>{servers.push(s);await new Promise((ok,no)=>s.once('error',no).listen(port,'127.0.0.1',ok))}
let phase='prepare',active=0,mode='ok',previous,previousWire,checks=0
const step=name=>{phase=name;console.log('STAGE '+name)}
async function worker(input){
  const child=spawn('sudo',['-n','-u','nobody','/usr/bin/env','-i','PATH=/usr/bin:/bin','HOME=/nonexistent','NEXT_TELEMETRY_DISABLED=1','NODE_ENV=production','MCP_SPLIT_FIXTURE=8041852969',process.execPath,'tests/split/worker.mjs'],{stdio:['pipe','pipe','pipe']})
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
  workers.push({child,exit,send,wait})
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
  await publisher.$disconnect()
  await owner.$executeRawUnsafe('ALTER ROLE fixture_publisher NOLOGIN')
  const config={enabled:true,pin:{id,organizationId},issuer,clients:clients.map(c=>c.client_id),consent:nonce(),release:digest(['synthetic',organizationId,bundle])}
  await owner.$executeRaw`INSERT INTO mcp_private."Organization" (organization,enabled,consent_actor,consent_version,consent_reference,consent_at) VALUES (${organizationId},true,${id},'aggregate-v1',${config.consent},now())`
  const [p]=await owner.$queryRaw`SELECT current_database() AS name,oid::text AS oid,(SELECT system_identifier::text FROM pg_control_system()) AS cluster,current_setting('max_connections')::int AS maximum,current_setting('superuser_reserved_connections')::int+COALESCE(current_setting('reserved_connections',true),'0')::int AS reserved FROM pg_database WHERE datname=current_database()`
  const attestation={privateRole:'fixture_runtime',profile:{publisher:{role:'fixture_publisher'},private:{role:'fixture_runtime',targetHash:physicalTargetHash(p.name,p.oid,p.cluster)},capacity:{privateRoleLimit:2,privateServerMaxConnections:p.maximum,privateReservedConnections:p.reserved,privateClusterHash:hostedClusterHash(p.cluster)}}}
  await owner.$disconnect()
  await crm.$disconnect()
  step('crm-authority')
  const sessions=new Map(),approved=new Set()
  const authority=syntheticAuthority(config,decider,sid=>sessions.get(sid)?.actor,authorityKeys.privateKey,instanceKeys.publicKey)
  const crmServer=createServer({...cert('authority'),ca,requestCert:true,rejectUnauthorized:false},async(req,res)=>{
    try{
      assert.equal(req.method,'POST')
      let body=''
      for await(const part of req){body+=part;if(body.length>4096)throw Error()}
      if(req.url==='/decision'){
        assert.ok(req.socket.authorized&&req.socket.getPeerCertificate().subject.CN==='worker')
        const q=JSON.parse(JSON.parse(body)[0])
        if(q.phase==='grant'){assert.ok(approved.has(q.client));checks++}
        const answer=await authority.decide(body)
        previousWire=body
        if(mode==='expired')return res.end(seal({...JSON.parse(JSON.parse(answer)[0]),time:Date.now()-20000},authorityKeys.privateKey))
        if(mode==='replay')return res.end(previous)
        previous=answer
        return res.end(answer)
      }
      assert.equal(req.headers.origin,crmOrigin)
      const data=JSON.parse(body)
      if(req.url==='/login'){
        const user=await decider.user.findUnique({where:{email:data.email},select:{id:true,organizationId:true,sessionVersion:true,password:true}})
        if(!user||!await bcrypt.compare(data.password,user.password))throw Error()
        const sid=nonce(),csrf=nonce()
        sessions.set(sid,{csrf,actor:{id:user.id,organizationId:user.organizationId,sessionVersion:user.sessionVersion}})
        res.setHeader('Set-Cookie','__Host-crm='+sid+'; Secure; HttpOnly; SameSite=Strict; Path=/')
        return res.end(csrf)
      }
      const sid=req.headers.cookie?.split('=')[1],session=sessions.get(sid)
      if(!session||session.csrf!==data.csrf||req.url!=='/consent')throw Error()
      const ticket=await authority.login(sid,data.uid,data.client,data.allow===true)
      if(data.allow===true)approved.add(data.client)
      res.end(ticket)
    }catch{res.writeHead(403);res.end()}
  })
  await listen(crmServer,3444)
  const jwk=generateKeyPairSync('rsa',{modulusLength:2048}).privateKey.export({format:'jwk'})
  Object.assign(jwk,{kid:randomUUID(),alg:'RS256',use:'sig'})
  const boot={config,clients,bundle,attestation,privateUrl:privateUrl('runtime'),cookies:[nonce()],encryption:Buffer.from(nonce(),'hex').toString('base64'),
    jwks:{keys:[jwk]},tls:{ca,...cert('worker')},endpoint:cert('gateway'),
    signing:instanceKeys.privateKey.export({type:'pkcs8',format:'pem'}),authority:authorityKeys.publicKey.export({type:'spki',format:'pem'})}
  step('independent-next')
  for(const port of [3451,3452])await worker({...boot,port})
  assert.notEqual(workers[0].pid,workers[1].pid)
  const hits=new Set()
  await listen(createServer(cert('gateway'),(req,res)=>{
    // Cookies ignore ports. Keep CRM sessions outside both MCP workers.
    if(/(__Host-crm|auth-token|legalhub-mcp-session)=/.test(req.headers.cookie||'')){
      res.writeHead(403);res.end();return
    }
    const index=active
    const upstream=forward({hostname:'127.0.0.1',port:3451+index,method:req.method,path:req.url,headers:req.headers,ca,...cert('proxy'),agent:false},r=>{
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
    const r=await c.post(crmOrigin+'/login',{headers:{origin:crmOrigin},data:{email:person.email,password:person.password}})
    assert.equal(r.status(),200)
    const csrf=await r.text()
    const blocked=await c.get(issuer+'/oauth/authorize',{maxRedirects:0})
    assert.equal(blocked.status(),403)
    assert.equal(blocked.headers()['x-synthetic-next'],undefined)
    return (uid,allow=false)=>c.post(crmOrigin+'/consent',{headers:{origin:crmOrigin},data:{client,uid,csrf,allow}})
  }
  const decision=await login(actors[0]),foreign=await login(actors[1])
  assert.equal((await foreign(nonce())).status(),403)
  process.env.SHARED_DEMO_BINDING=organizationId+':'+id
  assert.equal((await decision(nonce())).status(),403)
  delete process.env.SHARED_DEMO_BINDING
  const http=await context()
  assert.equal((await http.post(crmOrigin+'/decision',{data:'unsigned'})).status(),403)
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
    const ticket=await (await decision(uid)).text()
    const view=()=>c.get(url.href,{headers:{'x-pilot-ticket':ticket},maxRedirects:0})
    const page=await view()
    assert.equal(page.status(),200)
    const html=await page.text()
    assert.match(html,/SYNTHETIC ONLY/)
    assert.equal((await view()).status(),403)
    const csrf=html.match(/name="csrf" value="([^"]+)"/)[1]
    active=1-active
    const post=await c.post(url.href,{headers:{origin:url.origin,'x-pilot-ticket':await (await decision(uid,true)).text()},form:{csrf,decision:'allow'},maxRedirects:0})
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
  const original=await authorize()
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
  assert.equal(hits.size,2)
  await assert.rejects(authority.decide(previousWire))
  for(mode of ['replay','expired'])assert.equal((await raw(grant)).status(),401)
  mode='ok'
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
  approved.clear()
  assert.equal((await raw(next)).status(),401)
  approved.add(client)
  step('outage')
  crmServer.closeAllConnections()
  await new Promise(ok=>crmServer.close(ok))
  assert.equal((await raw(next)).status(),401)
  assert.equal((await refresh(next)).status(),400)
  for(const w of workers)w.send({op:'stop'})
  for(const w of workers)assert.equal((await w.exit)[0],0)
  step('journal')
  const [stats]=await owner.$queryRaw`SELECT count(*)::int AS n FROM pg_stat_activity WHERE usename IN ('fixture_runtime','fixture_publisher')`
  assert.equal(stats.n,0)
  const journal=await owner.$queryRaw`SELECT tool,outcome FROM mcp_private."Journal"`
  assert.equal(journal.filter(r=>r.tool==='analytics_summary'&&r.outcome==='allowed').length,2)
  assert.equal(journal.filter(r=>r.tool==='analytics_catalog'&&r.outcome==='allowed').length,1)
  assert.ok(journal.some(r=>r.tool==='analytics_summary'&&r.outcome==='denied'))
  step('transaction')
  const {proveTransactions}=await import('./transaction.mjs')
  await proveTransactions(owner,boot)
  console.log('SPLIT_NEXT_PASS instances=2 private=2 idlePeer=1 publisher=0 crmPool=0 stopped=true')
}
try{await run()}catch(error){
  const site=String(error.stack).split('\n').find(line=>line.includes('flow.mjs:'))?.match(/flow\.mjs:\d+/)?.[0]
  console.log('REFUSED',phase,site,error.constructor.name,Number.isInteger(error.actual)?error.actual:'',/^P\d{4}$/.test(error.code)?error.code:'')
  process.exitCode=1
}finally{
  for(const w of workers)w.child.stdin.end()
  for(const server of servers){server.closeAllConnections();server.close()}
  await Promise.allSettled(contexts.map(c=>c.dispose()))
  await Promise.allSettled([crm,decider,publisher,owner].map(c=>c.$disconnect()))
}
