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
import {prepareCases} from '../../serving/review/caseProjection.mjs'
import {summaryFor,catalogFor,validateProjection} from '../../serving/ledger.mjs'
import {summaryOutput,servingCatalog,servingSummary} from '../../src/lib/mcp/schemas.mjs'
import {physicalTargetHash,hostedClusterHash} from '../../src/lib/mcp/hostedProfile.mjs'
import {signToken} from '../../src/lib/authToken.ts'

import {createPublicKey} from 'node:crypto'
import {deliver} from '../../serving/review/delivery.mjs'
import {prepare,provision,env} from './evidence.mjs'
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
const crmOrigin='https://localhost:3444',authorityOrigin='https://localhost:3446'
const clients=['fixture-client-a','fixture-client-b'].map((client_id,i)=>({client_id,redirect_uris:['https://127.0.0.1:3445/callback-'+(i?'b':'a')],response_types:['code'],grant_types:['authorization_code','refresh_token'],token_endpoint_auth_method:'none'}))
const keypair=()=>generateKeyPairSync('ed25519')
const authorityKeys=keypair(),instanceKeys=keypair(),sessionKeys=keypair()
const servers=[],workers=[],contexts=[]
const context=async()=>{const c=await request.newContext({timeout:10000});contexts.push(c);return c}
const listen=async(s,port)=>{servers.push(s);await new Promise((ok,no)=>s.once('error',no).listen(port,'127.0.0.1',ok))}
let authority,bridgeChild
let phase='prepare',active=0
const step=name=>{phase=name;console.log('STAGE '+name)}
async function worker(input){
  const child=spawn('sudo',['-n','-u','nobody','/usr/bin/env','-i','SSL_CERT_FILE=/etc/ssl/certs/ca-certificates.crt','SSL_CERT_DIR=/etc/ssl/certs','PATH=/usr/bin:/bin','HOME=/nonexistent','NEXT_TELEMETRY_DISABLED=1','NODE_ENV=production','NODE_EXTRA_CA_CERTS='+resolve('tests/durable/public-ca.crt'),'MCP_ENABLED=true','VERCEL_PROJECT_ID=isolated-project','VERCEL_DEPLOYMENT_ID=isolated-mcp',process.execPath,'tests/managed/pilot-worker.mjs'],{stdio:['pipe','pipe','pipe']})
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
    const customer=await crm.client.create({data:{organizationId:org.id,firstName:'hidden',lastName:'private-canary',createdAt:new Date('2026-11-10Z')}})
    const work=await crm.service.create({data:{organizationId:org.id,name:'Zezwolenie na pracę'}})
    const residence=await crm.service.create({data:{organizationId:org.id,name:'Временный вид на жительство'}})
    const custom=await crm.service.create({data:{organizationId:org.id,name:'private-canary'}})
    const seed=(count,status,serviceId,date='2026-11-10Z')=>crm.case.createMany({data:Array.from({length:count},()=>({
      organizationId:org.id,clientId:customer.id,serviceId,status,createdAt:new Date(date)}))})
    await seed(n,'В работе',work.id)
    await seed(5,'Архив',residence.id)
    await seed(n===10?5:1,'private-canary',custom.id,'2025-01-10Z')
    const key=Buffer.from(nonce(),'hex')
    const review={ledger:publisher,mode:'synthetic_genesis',key,pins:[],history:[]}
    const at=new Date('2026-12-15T12:00Z')
    const prepare=()=>prepareCases(crm,actor,'2026-11',at,review)
    const candidate=await prepare()
    assert.equal(candidate.readyForPublication,false)
    const bundle=candidate.payload
    if(n===10){
      assert.equal(bundle.cases.atRelease.total.value,20)
      assert.equal(bundle.cases.createdInMonth.total.value,15)
      assert.equal(bundle.cases.atRelease.byService.value.other,5)
    }else{
      assert.equal(bundle.cases.atRelease.total.state,'suppressed')
      assert.equal(bundle.cases.createdInMonth.total.state,'suppressed')
      await assert.rejects(prepareCases(crm,{...actor,organizationId:actors[0].actor.organizationId},'2026-11',at,review))
      for(const field of ['clientId','serviceId']){
        const bad=await crm.case.create({data:{organizationId:org.id,clientId:customer.id,serviceId:work.id,
          [field]:actors[0][field],createdAt:at}})
        await assert.rejects(prepare,/CASE_REVIEW_REQUIRED/)
        await crm.case.delete({where:{id:bad.id}})
      }
    }
    const service=createAnalyticsService(crm,new PostgresAnalyticsReleaseStore(publisher),()=>new Date('2026-12-15T12:00Z'))
    const legacy=summaryOutput.parse(await service.query(actor,{month:'2026-11',metric:'summary'}))
    assert.deepEqual(legacy.metrics,bundle.metrics)
    const old=validateProjection([{payload:legacy}],{pin:{organizationId:org.id},release:digest(['synthetic',org.id,legacy])})
    assert.equal(servingCatalog.parse(catalogFor(old)).coverage.caseBreakdown,'legacy_release_missing_case_breakdown')
    assert.ok(!('cases' in servingSummary.parse(summaryFor(old,{month:old.month,metric:'summary'}))))
    assert.equal(bundle.metrics.leads_created.value,n)
    assert.equal(bundle.metrics.clients_created.state,'suppressed')
    await publisher.$executeRaw`INSERT INTO analytics_private."Release" (organization,month,payload) VALUES (${org.id},'synthetic-projection-v2',${JSON.stringify(bundle)}::jsonb)`
    await assert.rejects(prepare,/CASE_REVIEW_REQUIRED/)
    if(n===10){
      const next=()=>prepareCases(crm,actor,'2026-11',new Date('2026-12-16T12:00Z'),
        {ledger:publisher,mode:'synthetic_successor',key,pins:[candidate.pin],history:[candidate.privateReview]})
      assert.equal((await next()).payload.cases.atRelease.total.value,20)
      const addition=await crm.case.create({data:{organizationId:org.id,clientId:customer.id,serviceId:work.id,status:'В работе',createdAt:new Date('2026-11-10Z')}})
      await assert.rejects(next,/CASE_REVIEW_REQUIRED/)
      await crm.case.delete({where:{id:addition.id}})
      await crm.lead.create({data:{organizationId:org.id,fullName:'private-canary',source:'manual',createdAt:new Date('2026-11-10Z')}})
      await assert.rejects(next,/CASE_REVIEW_REQUIRED/)
    }
    actors.push({actor,password,email,bundle,clientId:customer.id,serviceId:work.id})
  }
  const {actor,bundle}=actors[0],{id,organizationId}=actor
  const email=randomUUID()+'@example.invalid',password=nonce()
  const other=await crm.user.create({data:{organizationId,role:'admin',name:'Other',email,password:await bcrypt.hash(password,4)}})

  await publisher.$disconnect()
  await owner.$executeRawUnsafe('ALTER ROLE fixture_publisher NOLOGIN')
  const {installIdentity}=await import('./identity.mjs')
  const identity=await installIdentity(crm,root,actor)
  const config={current:'TestRezidents.current.v1',identity,pilot:'TestRezidents',crmOrigin,authorityOrigin,callbacks:clients.map(c=>c.redirect_uris[0]),enabled:true,pin:{id,organizationId},issuer,clients:clients.map(c=>c.client_id),consent:nonce(),release:digest(['synthetic',organizationId,bundle])}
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

  const publicPEM=pair=>pair.publicKey.export({type:'spki',format:'pem'})
  const privatePEM=pair=>pair.privateKey.export({type:'pkcs8',format:'pem'})
  const session=publicPEM(sessionKeys),peer=publicPEM(instanceKeys)
  const identityUrl=crmUrl('legalhub_testrezidents_identity')
  async function control(message){
    const ready=once(authority,'message',{signal:AbortSignal.timeout(8000)})
    authority.send(message)
    assert.equal((await ready)[0],'ready')
  }
  authority=fork('tests/managed/isolated-identity.mjs',[],{env:{
    NODE_ENV:'production',NODE_EXTRA_CA_CERTS:resolve('tests/durable/public-ca.crt')},silent:true})
  await control({endpoint:cert('authority'),url:identityUrl,input:{
    config,signing:privatePEM(authorityKeys),peer,session}})
  bridgeChild=spawn('sudo',['-n','-u','nobody','/usr/bin/env','-i','NODE_ENV=production',
    'NODE_EXTRA_CA_CERTS='+resolve('tests/durable/public-ca.crt'),process.execPath,
    'tests/managed/isolated-bridge.mjs'],{stdio:['pipe','pipe','ignore']})
  const bridgeLines=createInterface({input:bridgeChild.stdout})[Symbol.asyncIterator]()
  bridgeChild.stdin.write(JSON.stringify({endpoint:cert('worker'),secret:process.env.JWT_SECRET,
    input:{currentManagement:true,config,signing:privatePEM(sessionKeys),authority:publicPEM(authorityKeys)}})+'\n')
  const bridgePID=(await bridgeLines.next()).value?.match(/^READY (\d+)$/)?.[1]
  assert.ok(bridgePID&&bridgePID!==String(authority.pid))
  const jwk=generateKeyPairSync('rsa',{modulusLength:2048}).privateKey.export({format:'jwk'})
  Object.assign(jwk,{kid:randomUUID(),alg:'RS256',use:'sig'})
  const boot={config,attestation,privateUrl:privateUrl('runtime'),cookies:[nonce()],encryption:Buffer.from(nonce(),'hex').toString('base64'),
    jwks:{keys:[jwk]},tls:{ca},endpoint:cert('gateway'),
    signing:instanceKeys.privateKey.export({type:'pkcs8',format:'pem'}),authority:authorityKeys.publicKey.export({type:'spki',format:'pem'})}
  const [authorityRole]=await crm.$queryRaw`SELECT oid::text AS id,rolname::text AS name
    FROM pg_roles WHERE rolname='legalhub_testrezidents_identity' AND NOT rolsuper AND NOT rolcreaterole AND NOT rolbypassrls`
  const [dbPin]=await crm.$queryRaw`SELECT current_database() AS name,oid::text AS oid,
    (SELECT system_identifier::text FROM pg_control_system()) AS cluster FROM pg_database WHERE datname=current_database()`
  boot.crmEvidence={role:authorityRole,dbPin,target:physicalTargetHash(dbPin.name,dbPin.oid,dbPin.cluster),
    inputs:digest([config,identityUrl,session,boot.authority,peer])}
  await crm.$disconnect()
  await prepare(boot,owner)
  step('independent-artifacts')
  const {endpoint,tls,crmEvidence,...fixed}=boot
  const runtime={...env,MCP_ENABLED:'true',VERCEL_PROJECT_ID:'isolated-project',VERCEL_DEPLOYMENT_ID:'isolated-mcp',MCP_SERVING_CONFIG:'signed-config'}
  const environment=digest(Object.entries(runtime).sort(([a],[b])=>a<b?-1:1))
  const enrolled=structuredClone(boot)
  await provision(enrolled,{},{environment})
  const roots=JSON.parse(readFileSync(process.env.CONTROL_ROOT+'/public.json','utf8'))
  await owner.$transaction(async tx=>{
    await tx.$executeRawUnsafe('SET LOCAL ROLE fixture_delivery')
    await deliver(tx,enrolled.proof,{release:createPublicKey(roots.release),custody:createPublicKey(roots.custody)})
  })
  for(const port of [3451,3452])await worker({endpoint,tls,port,config:fixed})
  assert.equal(new Set([bridgePID,String(authority.pid),...workers.map(w=>w.pid)]).size,4)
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
    const token=await signToken({role:'admin',...person.actor})
    return async (uid,client)=>{
      const url=crmOrigin+'/bridge?'+new URLSearchParams({client,uid})
      const headers={cookie:'auth-token='+token}
      if(uid==='status')return c.get(crmOrigin+'/bridge?status=1',{headers})
      if(uid==='language')return c.get(crmOrigin+'/bridge?manage=1&lang='+client,{headers})
      if(uid==='manage'){
        const manage=crmOrigin+'/bridge?manage=1'
        const form=await c.get(manage,{headers})
        assert.equal(form.status(),200)
        const csrf=(await form.text()).match(/name="csrf" value="([^"]+)"/)[1]
        return c.post(manage,{headers:{...headers,origin:crmOrigin},form:{csrf,provider:'0'}})
      }
      const loggedOut=await c.get(url,{headers:{cookie:''},maxRedirects:0})
      const resume=await loggedOut.text()
      assert.equal(loggedOut.status(),200)
      assert.ok(resume.includes('href="/login"')&&resume.includes('href="/bridge?uid='+uid+'&amp;client='+client+'"'))
      assert.ok(!resume.includes('name="csrf"'))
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
  const demo=await login({...actors[0],actor:{...actor,sharedDemo:true}})
  const status=async(chatgpt,claude)=>{
    const view=await decision('status')
    assert.equal(view.status(),200)
    assert.deepEqual(await view.json(),{chatgpt,claude})
  }
  for(const [lang,word] of [['ru','Отключить'],['ua','Відключити'],['pl','Odłącz']]){
    assert.ok((await (await decision('language',lang)).text()).includes(word))
  }
  await status('disconnected','disconnected')
  for(const disallowed of [sibling,foreign,demo]){
    assert.equal((await disallowed('status')).status(),403)
    assert.equal((await disallowed(nonce(),clients[0].client_id)).status(),403)
  }
  await decider.$disconnect()
  const http=await context()
  const probe=async()=> (await decision(nonce(),clients[0].client_id)).status()
  assert.equal(await probe(),303)
  await control({op:'challenge'})
  const claim={scope:scopeOf(config),client:clients[0].client_id,phase:'approve',binding:digest(nonce()),
    version:actor.sessionVersion,actor:id,organization:organizationId,audience:authorityOrigin+'/session'}
  for(const [override,keys] of [[{},instanceKeys],[{audience:issuer},sessionKeys],
      [{actor:other.id},sessionKeys],[{organization:actors[1].actor.organizationId},sessionKeys],
      [{scope:nonce()},sessionKeys],[{version:actor.sessionVersion+1},sessionKeys],
      [{time:Date.now()-120000},sessionKeys],[{client:'outside'},sessionKeys]]){
    const packet=seal({...claim,time:Date.now(),nonce:nonce(),...override},keys.privateKey)
    const result=await http.post(authorityOrigin+'/session',{data:packet,maxRedirects:0,maxRetries:0})
    assert.equal(result.status(),403)
  }
  assert.equal((await http.post(crmOrigin+'/decision',{data:'{}'})).status(),404)
  assert.equal((await http.get(authorityOrigin+'/bridge')).status(),404)
  console.log('SPLIT_PROCESSES_SESSION_ASSERTION_REPLAY_AND_SCOPE_PASS')
  for(const [change,restore] of [
    ['GRANT legalhub_testrezidents_identity TO fixture_manager WITH SET TRUE','GRANT legalhub_testrezidents_identity TO fixture_manager WITH SET FALSE'],
    ['GRANT fixture_login TO legalhub_testrezidents_identity','REVOKE fixture_login FROM legalhub_testrezidents_identity'],
    ['GRANT SELECT (email) ON "User" TO legalhub_testrezidents_identity','REVOKE SELECT (email) ON "User" FROM legalhub_testrezidents_identity'],
    ['ALTER POLICY lh_identity_limit ON "User" USING (true)','ALTER POLICY lh_identity_limit ON "User" USING (id='+id+' AND "organizationId"=\''+organizationId+'\')']
  ]){
    await crm.$executeRawUnsafe(change)
    assert.equal(await probe(),403)
    await crm.$executeRawUnsafe(restore)
    assert.equal(await probe(),303)
  }
  console.log('MANAGED_IDENTITY_DRIFT_AND_RECOVERY_PASS')
  const exchange=(form,client)=>http.post(issuer+'/oauth/token',{form:{...form,client_id:client,resource}})
  const browserSession=await context()
  async function authorize({client_id:client,redirect_uris:[callback]}){
    const c=browserSession,verifier=nonce(),state=nonce()
    const params=new URLSearchParams({response_type:'code',client_id:client,redirect_uri:callback,scope:'analytics:read crm.current:read offline_access',resource,code_challenge:createHash('sha256').update(verifier).digest('base64url'),code_challenge_method:'S256',state})
    if(client===b.client_id)params.set("prompt","consent")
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
    const post=await c.post(url.href,{headers:{origin:url.origin},form:{ticket:approval,csrf,decision:client===a.client_id?'current':'allow'},maxRedirects:0})
    assert.equal(post.status(),303)
    const resume=await c.get(new URL(post.headers().location,issuer).href,{maxRedirects:0})
    assert.equal(resume.status(),303)
    const end=new URL(resume.headers().location)
    assert.equal(end.origin+end.pathname,callback)
    assert.equal(end.searchParams.get('iss'),issuer)
    assert.equal(end.searchParams.get('state'),state)
    // Consent was recorded, but the provider has not exchanged the code.
    await status(client===a.client_id?'disconnected':'current','disconnected')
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
      if(name==='crm_help'){
        const names=(await sdk.listTools()).tools.map(t=>t.name)
        assert.ok(names.includes('crm_query'))
        assert.ok(names.includes('crm_records'))
        if(!t.scope.includes('crm.current:read')){
          const denied=await sdk.callTool({name:'crm_query',arguments:{domain:'cases'}})
          assert.equal(denied.isError,true)
          assert.equal(denied.structuredContent,undefined)
          assert.match(denied._meta['mcp/www_authenticate'][0],/crm.current:read.*insufficient_scope/)
        }
        return await sdk.callTool({name,arguments:{lang:'pl',topic:'workflow'}})
      }
      return await sdk.callTool({name,arguments:name==='analytics_catalog'?{}:{month:'2026-11',metric:'summary'}})
    }finally{await sdk.close()}
  }
  step('discovery')
  const meta=await (await http.get(issuer+'/.well-known/oauth-authorization-server')).json()
  assert.equal(meta.issuer,issuer)
  assert.equal(meta.authorization_response_iss_parameter_supported,true)
  step('consent-exchange')
  const [a,b]=clients
  const original=await authorize(a)
  await status('current','disconnected')
  const second=await authorize(b)
  await status('current','reports')
  assert.match(original.scope,/crm.current:read/)
  assert.doesNotMatch(second.scope,/crm.current:read/)
  const verify=async tokens=>{
    const help=await tool(tokens,'crm_help')
    assert.match(help.structuredContent.cards[0].text,/odpowiedzialn/)
    const catalog=await tool(tokens,'analytics_catalog')
    assert.ok(catalog.structuredContent.metrics.every(m=>m.minimumCell===5))
    assert.deepEqual(catalog.structuredContent.coverage.availablePeriods,['2026-11'])
    assert.equal(catalog.structuredContent.coverage.asOf,bundle.asOf)
    const result=await tool(tokens)
    assert.deepEqual(result.structuredContent.cases,bundle.cases)
    assert.equal(result.structuredContent.cases.atRelease.active.value,15)
    assert.equal(result.structuredContent.cases.atRelease.closed.value,5)
    assert.equal(result.structuredContent.cases.atRelease.byStatus.value.in_progress,10)
    assert.equal(result.structuredContent.cases.createdInMonth.byService.value.temporary_residence,5)
    assert.ok(!JSON.stringify(result).includes('private-canary'))
    assert.equal(result.structuredContent.metrics.leads_created.value,10)
    assert.deepEqual(result.structuredContent.metrics.clients_created,{state:'suppressed',value:null})
  }
  await verify(original)
  await verify(second)
  console.log('CASE_SNAPSHOT_COHORT_LEGACY_PRIVACY_PASS')
  console.log('NATIVE_OAUTH_TWO_CLIENTS_TWO_TOOLS_DEMO_TENANT_PASS')
  const advance=async days=>{
    await owner.$executeRaw`DELETE FROM mcp_private."Quota"`
    await control({op:'advance',days})
    for(const w of workers){w.send({op:'advance',days});await w.wait('DONE')}
  }
  const limits=await owner.$queryRaw`SELECT model, bool_and(expires-now()>interval '89 days')::int AS ok
    FROM mcp_private."Artifact" WHERE model IN ('Grant','RefreshToken') GROUP BY model`
  assert.equal(limits.length,2)
  assert.ok(limits.every(x=>x.ok===1))
  const [check]=await owner.$queryRaw`SELECT count(*)::int AS n FROM mcp_private."Connection" WHERE expires>now()+interval '364 days'`
  assert.equal(check.n,2)
  step('refresh-day-32')
  await advance(32)
  const refresh=async(tokens,client)=>{
    const r=await exchange({grant_type:'refresh_token',refresh_token:tokens.refresh_token},client)
    console.log('REFRESH_STATUS',r.status())
    assert.equal(r.status(),200)
    const next=await r.json()
    assert.ok(next.refresh_token&&next.refresh_token!==tokens.refresh_token&&next.expires_in<=300)
    return next
  }
  const midA=await refresh(original,a.client_id),midB=await refresh(second,b.client_id)
  await verify(midA)
  await verify(midB)
  step('refresh-day-100')
  await advance(100)
  const freshA=await refresh(midA,a.client_id),freshB=await refresh(midB,b.client_id)
  assert.match(freshA.scope,/crm.current:read/)
  assert.doesNotMatch(freshB.scope,/crm.current:read/)
  await verify(freshA)
  await verify(freshB)
  console.log('ROTATED_DAY_32_AND_100_PASS')
  step('revoke-one')
  const denied=async tokens=>assert.equal((await http.post(resource,{headers:{authorization:'Bearer '+tokens.access_token},data:{}})).status(),401)
  await crm.user.update({where:{id},data:{role:'employee'}})
  await denied(freshA)
  await crm.user.update({where:{id},data:{role:'admin'}})
  const rows=await owner.$queryRaw`SELECT id,client FROM mcp_private."Connection" WHERE NOT revoked`
  assert.equal(rows.length,2)
  const connection=rows.find(r=>r.client===a.client_id)
  await advance(0)
  assert.equal((await decision('manage',a.client_id)).status(),200)
  await status('disconnected','reports')
  console.log('MANAGEMENT_OAUTH_STATUS_AND_REVOKE_PASS')
  await advance(100)
  await denied(freshA)
  await verify(freshB)
  const journal=await owner.$queryRaw`SELECT connection,tool,count(*)::int AS n FROM mcp_private."Journal" WHERE outcome='allowed' GROUP BY connection,tool`
  const calls=await owner.$queryRaw`SELECT count(*)::int AS n FROM mcp_private."Artifact" WHERE CASE WHEN model='CurrentJournalV1' THEN value::jsonb END @> '{"tool":"crm_help","outcome":"allowed"}'::jsonb`
  assert.equal(calls[0].n,7)
  assert.equal(journal.length,4)
  assert.deepEqual(journal.map(r=>r.n).sort(),[3,3,4,4])
  console.log('ROLE_REVOKE_INDEPENDENT_CLIENT_JOURNAL_PASS')
  await advance(191)
  assert.equal((await exchange({grant_type:'refresh_token',refresh_token:freshB.refresh_token},b.client_id)).status(),400)
  console.log('INACTIVE_REFRESH_EXPIRED_PASS')
  for(const w of workers){w.send({op:'stop'});assert.equal((await w.exit)[0],0)}
}
try{await run()}catch(error){
  const site=String(error.stack).split('\n').find(line=>line.includes('direct.mjs:'))?.match(/direct\.mjs:\d+/)?.[0]
  console.log('REFUSED',phase,site,error.constructor.name,Number.isInteger(error.actual)?error.actual:'')
  process.exitCode=1
}finally{
  authority?.kill()
  bridgeChild?.stdin.end()
  for(const w of workers)w.child.stdin.end()
  for(const server of servers){server.closeAllConnections?.();server.close()}
  await Promise.allSettled(contexts.map(c=>c.dispose()))
  await Promise.allSettled([crm,decider,publisher,owner].map(c=>c.$disconnect()))
}
