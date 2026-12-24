import assert from 'node:assert/strict'
import {createServer,request as forward} from 'node:https'
import {readFileSync} from 'node:fs'
import {resolve} from 'node:path'
import {spawn,fork} from 'node:child_process'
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
import {signToken} from '../../src/lib/authToken.ts'

import {prepare,provision,verifyInstallation} from './evidence.mjs'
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
const crm=db(crmUrl('synthetic')),decider=db(crmUrl('fixture_login'))
const owner=db('postgresql://synthetic@localhost:25432/private_fixture?host='+root+'/ledger&connection_limit=1')
const publisher=db(privateUrl('publisher'))
const issuer='https://127.0.0.1:3443/api/legalhub',resource=issuer+'/mcp'
const crmOrigin='https://localhost:3444'
const clients=['fixture-client-a','fixture-client-b'].map((client_id,i)=>({client_id,redirect_uris:['https://127.0.0.1:3445/callback-'+(i?'b':'a')],response_types:['code'],grant_types:['authorization_code','refresh_token'],token_endpoint_auth_method:'none'}))
const keypair=()=>generateKeyPairSync('ed25519')
const authorityKeys=keypair(),instanceKeys=keypair()
const servers=[],workers=[],contexts=[]
const context=async()=>{const c=await request.newContext({timeout:10000});contexts.push(c);return c}
const listen=async(s,port)=>{servers.push(s);await new Promise((ok,no)=>s.once('error',no).listen(port,'127.0.0.1',ok))}
let authority
let phase='prepare',active=0,checks=0
const step=name=>{phase=name;console.log('STAGE '+name)}
async function worker(input){
  const child=spawn('sudo',['-n','-u','nobody','/usr/bin/env','-i','SSL_CERT_FILE=/etc/ssl/certs/ca-certificates.crt','SSL_CERT_DIR=/etc/ssl/certs','PATH=/usr/bin:/bin','HOME=/nonexistent','NEXT_TELEMETRY_DISABLED=1','NODE_ENV=production','NODE_EXTRA_CA_CERTS='+resolve('tests/durable/public-ca.crt'),process.execPath,'tests/durable/worker.mjs'],{stdio:['pipe','pipe','pipe']})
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
  await provision(input)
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

  await publisher.$disconnect()
  await owner.$executeRawUnsafe('ALTER ROLE fixture_publisher NOLOGIN')
  const config={pilot:'TestRezidents',crmOrigin,callbacks:clients.map(c=>c.redirect_uris[0]),enabled:true,pin:{id,organizationId},issuer,clients:clients.map(c=>c.client_id),consent:nonce(),release:digest(['synthetic',organizationId,bundle])}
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
  const boot={config,attestation,privateUrl:privateUrl('runtime'),cookies:[nonce()],encryption:Buffer.from(nonce(),'hex').toString('base64'),
    jwks:{keys:[jwk]},tls:{ca},endpoint:cert('gateway'),
    signing:instanceKeys.privateKey.export({type:'pkcs8',format:'pem'}),authority:authorityKeys.publicKey.export({type:'spki',format:'pem'})}
  const [authorityRole]=await crm.$queryRaw`SELECT oid::text AS id,rolname::text AS name
    FROM pg_roles WHERE rolname='fixture_decider' AND NOT rolsuper AND NOT rolcreaterole AND NOT rolbypassrls`
  const [dbPin]=await crm.$queryRaw`SELECT current_database() AS name,oid::text AS oid,
    (SELECT system_identifier::text FROM pg_control_system()) AS cluster FROM pg_database WHERE datname=current_database()`
  boot.crmEvidence={role:authorityRole,dbPin,target:physicalTargetHash(dbPin.name,dbPin.oid,dbPin.cluster),
    inputs:digest([config,crmUrl('fixture_decider'),process.env.JWT_SECRET,boot.authority])}
  await crm.$disconnect()
  await prepare(boot,owner)
  step('independent-artifacts')
  for(const port of [3451,3452])await worker({...boot,port,revision:port===3451?1:2})
  assert.notEqual(workers[0].pid,workers[1].pid)
  const hits=new Set()
  let posts=0
  await listen(createServer(cert('gateway'),(req,res)=>{
    // Cookies ignore ports. Keep CRM sessions outside both MCP workers.
    if(/(__Host-crm|auth-token|legalhub-mcp-session)=/.test(req.headers.cookie||'')){
      res.writeHead(403);res.end();return
    }
    if(req.url==='/api/legalhub/mcp'&&req.method==='POST')posts++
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
    return async (uid,client)=>{
      const url=crmOrigin+'/bridge?'+new URLSearchParams({client,uid})
      const headers={cookie:'auth-token='+token}
      const get=await c.get(url,{headers,maxRedirects:0})
      if(get.status()!==200)return get
      const csrf=(await get.text()).match(/name="csrf" value="([^"]+)"/)[1]
      assert.equal((await c.post(url,{headers,form:{csrf,allow:'yes'},maxRedirects:0})).status(),403)
      return c.post(url,{headers:{...headers,origin:crmOrigin},form:{csrf,allow:'yes'},maxRedirects:0})
    }
  }
  const decision=await login(actors[0])
  const sibling=await login({actor:{id:other.id,organizationId,sessionVersion:other.sessionVersion},email,password})
  const foreign=await login(actors[1])
  for(const disallowed of [sibling,foreign]){
    assert.equal((await disallowed(nonce(),clients[0].client_id)).status(),403)
  }
  await decider.$disconnect()
  const http=await context()
  const exchange=(form,client)=>http.post(issuer+'/oauth/token',{form:{...form,client_id:client,resource}})
  async function authorize({client_id:client,redirect_uris:[callback]}){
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
    const answer=await decision(uid,client)
    assert.equal(answer.status(),303)
    const fragment=new URL(answer.headers().location)
    assert.equal(fragment.origin,new URL(issuer).origin)
    const [bound,ticket,approval]=fragment.hash.slice(1).split('.')
    assert.equal(bound,uid)
    const view=(index=active)=>c.get(url.href,{headers:{'x-pilot-ticket':ticket,'x-test-worker':String(index)},maxRedirects:0})
    const page=await view(0)
    assert.equal(page.status(),200)
    const html=await page.text()
    assert.match(html,/SYNTHETIC ONLY/)

    const csrf=html.match(/name="csrf" value="([^"]+)"/)[1]
    active=1-active
    const post=await c.post(url.href,{headers:{origin:url.origin},form:{ticket:approval,csrf,decision:'allow'},maxRedirects:0})
    assert.equal(post.status(),303)
    const resume=await c.get(new URL(post.headers().location,issuer).href,{maxRedirects:0})
    assert.equal(resume.status(),303)
    const end=new URL(resume.headers().location)
    assert.equal(end.origin+end.pathname,callback)
    assert.equal(end.searchParams.get('state'),state)
    const r=await exchange({grant_type:'authorization_code',code:end.searchParams.get('code'),redirect_uri:callback,code_verifier:verifier},client)
    assert.equal(r.status(),200)
    const tokens=await r.json()
    assert.ok(tokens.access_token&&tokens.refresh_token)
    return tokens
  }
  async function tool(t,name='analytics_summary'){
    const sdk=new Client({name:'split-synthetic',version:'1'})
    try{
      await sdk.connect(new StreamableHTTPClientTransport(new URL(resource),{requestInit:{headers:{Authorization:'Bearer '+t.access_token}},fetch:(url,init)=>fetch(url,{...init,signal:AbortSignal.timeout(12000)})}))
      return await sdk.callTool({name,arguments:name==='analytics_catalog'?{}:{month:'2026-11',metric:'summary'}})
    }finally{await sdk.close()}
  }
  step('consent-exchange')
  const [a,b]=clients
  const original=await authorize(a)
  // Even a properly signed request for B cannot use A's CRM consent.
  const decisionFor=async client=>{
    const packet=seal({scope:scopeOf(config),nonce:nonce(),client,time:Date.now(),phase:'grant',
      version:actor.sessionVersion,handle:nonce(),binding:nonce()},instanceKeys.privateKey)
    return (await http.post(crmOrigin+'/decision',{data:packet})).status()
  }
  assert.equal(await decisionFor(a.client_id),200)
  assert.equal(await decisionFor(b.client_id),403)
  const second=await authorize(b)
  assert.equal(await decisionFor(b.client_id),200)
  const rows=await owner.$queryRaw`SELECT client FROM mcp_private."Connection" WHERE NOT revoked ORDER BY client`
  assert.deepEqual(rows.map(r=>r.client),config.clients)
  console.log('INDEPENDENT_CONSENT_PASS')

  step('direct-overlap')
  const stop=async w=>{
    w.send({op:'stop'})
    assert.equal((await w.exit)[0],0)
  }
  async function stats(total){
    for(let i=0;i<50;i++){
      const [row]=await owner.$queryRaw`SELECT count(*)::int AS n,count(*) FILTER (WHERE state='idle')::int AS idle
        FROM pg_stat_activity WHERE usename='fixture_runtime'`
      if(row.n===total&&row.idle===total)return
      await new Promise(resolve=>setTimeout(resolve,30))
    }
    assert.fail('session leak')
  }
  // Existing sessions are idle. Fresh revision workers each get exactly one attempt.
  await worker({...boot,port:3453,revision:1})
  await worker({...boot,port:3454,revision:2})
  await stats(2)
  let rpcId=0
  async function invoke(i){
    const token=i%2?second:original
    const name=i%2?'analytics_catalog':'analytics_summary'
    const id=++rpcId
    const result=await http.post(resource,{
      headers:{'x-test-worker':String(i),authorization:'Bearer '+token.access_token,
        accept:'application/json, text/event-stream','mcp-protocol-version':'2025-11-25'},
      data:{jsonrpc:'2.0',id,method:'tools/call',params:{name,arguments:i%2?{}:{month:'2026-11',metric:'summary'}}},
      maxRedirects:0,maxRetries:0,timeout:6000
    })
    return {result,id}
  }
  async function one(i){
    const t=Date.now()
    const {result,id}=await invoke(i)
    const elapsed=Date.now()-t
    assert.ok(elapsed<6000)
    const body=await result.json()
    if(result.status()===200){
      assert.equal(body.id,id)
      assert.ok(body.result&&!body.result.isError)
      const content=body.result.structuredContent
      assert.match(content.dataSource,/SYNTHETIC ONLY/)
      if(i%2)assert.ok(content.metrics.length>0&&content.metrics.every(m=>m.minimumCell===5))
      else{
        assert.equal(content.metrics.leads_created.value,10)
        assert.deepEqual(content.metrics.clients_created,{state:'suppressed',value:null})
        assert.equal(content.asOf,bundle.asOf)
      }
    }else{
      assert.equal(result.status(),503)
      assert.deepEqual(body,{error:'REQUEST_UNAVAILABLE'})
    }
    return [result.status(),elapsed]
  }
  const ledger=async db=>(await db.$queryRaw`SELECT
    (SELECT count(*)::int FROM mcp_private."Journal" WHERE outcome='allowed') AS success,
    (SELECT coalesce(sum(count),0)::int FROM analytics_private."Quota") AS quota,
    (SELECT coalesce(sum(count),0)::int FROM mcp_private."Quota") AS ingress`)[0]
  async function waveOf(indices){
    const before=await ledger(owner),sent=posts,decisions=checks
    const wave=await Promise.all(indices.map(one))
    assert.equal(posts-sent,indices.length)
    const after=await ledger(owner)
    const admitted=wave.filter(([s])=>s===200).length
    assert.equal(after.success-before.success,admitted)
    // Each admitted call validates on access, inside the org lock and before disclosure.
    assert.ok(checks-decisions>=admitted*3)
    assert.equal(after.quota-before.quota,wave.filter(([s],i)=>s===200&&indices[i]%2===0).length*2)
    return wave
  }
  const wave=await waveOf([0,1,2,3])
  assert.deepEqual(wave.map(x=>x[0]),[200,200,503,503])
  console.log('TOOLS_WAVE_PASS idleBefore=2 statusMs='+JSON.stringify(wave))
  assert.equal(hits.size,4)
  // Occupy both global slots independently of the two runtime connections.
  await owner.$transaction(async tx=>{
    await tx.$queryRaw`SELECT 1 FROM pg_advisory_xact_lock(804554,1)`
    await tx.$queryRaw`SELECT 1 FROM pg_advisory_xact_lock(804554,2)`
    const before=await ledger(tx),sent=posts
    const denied=await Promise.all([one(0),one(1)])
    assert.deepEqual(denied.map(x=>x[0]),[503,503])
    assert.equal(posts-sent,2)
    assert.deepEqual(await ledger(tx),before)
  },{timeout:10000})
  const snap=await ledger(owner)
  workers[1].send({op:'rollback'})
  await workers[1].wait('DONE')
  assert.deepEqual(await ledger(owner),snap)
  const [locks]=await owner.$queryRaw`SELECT count(*)::int AS n FROM pg_locks WHERE locktype='advisory'
    AND classid=804554 AND objid IN (1,2) AND objsubid=2`
  assert.equal(locks.n,0)
  assert.deepEqual((await waveOf([0,1])).map(x=>x[0]),[200,200])
  console.log('SLOT_DENIAL_ROLLBACK_RECOVERY_PASS')

  await Promise.all(workers.map(stop))
  await stats(0)
  workers.length=0
  // Cold race. Count client arrivals separately from completed requests.
  for(const port of [3455,3456,3457,3458])await worker({...boot,port,revision:port%2+1})
  const cold=await waveOf([0,1,2,3])
  const admitted=cold.filter(x=>x[0]===200).length
  assert.ok(admitted<=2)
  console.log('DIRECT_COLD_PASS admitted='+admitted+' statusMs='+JSON.stringify(cold))
  await Promise.all(workers.map(stop))
  await stats(0)
  workers.length=0
  await worker({...boot,port:3459,revision:2})
  active=0
  assert.equal((await tool(original)).structuredContent.metrics.leads_created.value,10)
  await crm.user.update({where:{id},data:{role:'owner'}})
  assert.equal((await invoke(0)).result.status(),401)
  await crm.user.update({where:{id},data:{role:'admin'}})
  await crm.$disconnect()
  workers[0].send({op:'revoke',client:a.client_id})
  await workers[0].wait('DONE')
  assert.equal((await invoke(0)).result.status(),401)
  assert.equal((await exchange({grant_type:'refresh_token',refresh_token:original.refresh_token},a.client_id)).status(),400)
  const catalog=await tool(second,'analytics_catalog')
  assert.ok(catalog.structuredContent.metrics.length>0)
  console.log('PERSONAL_ADMIN_AND_INDEPENDENT_REVOCATION_PASS')
  await stop(workers[0])
  await stats(0)
  await verifyInstallation(boot,owner)
  step('delivery')
  const {exercise}=await import('./rotation.mjs')
  await exercise(boot,owner)

  console.log('DIRECT_RECOVERY_PASS remaining=0')
}
try{await run()}catch(error){
  const site=String(error.stack).split('\n').find(line=>line.includes('direct.mjs:'))?.match(/direct\.mjs:\d+/)?.[0]
  console.log('REFUSED',phase,site,error.constructor.name,Number.isInteger(error.actual)?error.actual:'')
  process.exitCode=1
}finally{
  authority?.kill()
  for(const w of workers)w.child.stdin.end()
  for(const server of servers){server.closeAllConnections?.();server.close()}
  await Promise.allSettled(contexts.map(c=>c.dispose()))
  await Promise.allSettled([crm,decider,publisher,owner].map(c=>c.$disconnect()))
}
