// Actual deployable-profile code through a private, verified synthetic transport.
import assert from 'node:assert/strict'
import {createServer} from 'node:http'
import {request as httpsRequest} from 'node:https'
import {spawn,spawnSync,execFileSync} from 'node:child_process'
import {randomUUID,randomBytes,createHash,generateKeyPairSync} from 'node:crypto'
import {readFileSync,writeFileSync,renameSync,openSync,closeSync} from 'node:fs'
import {join,resolve} from 'node:path'
import {PrismaClient} from '@prisma/client'
import bcrypt from 'bcryptjs'
import {SignJWT} from 'jose'
import {request} from 'playwright'
import {runHostedProfileBrowserRelay} from './fixtures/hosted-profile-browser.mjs'
import {Client,StreamableHTTPClientTransport} from '@modelcontextprotocol/client'
import {hostedProfileConfig,physicalTargetHash,hostedRouteHash,hostedClusterHash} from '../src/lib/mcp/hostedProfile.mjs'
import {assertHostedProfileSession} from '../src/lib/mcp/hostedProfileAttestation.ts'
import {createAnalyticsService} from '../src/lib/analytics/service.ts'
import {PostgresAnalyticsReleaseStore} from '../src/lib/analytics/releaseStore.ts'
import {releaseDigest} from '../src/lib/analytics/releaseIdentity.ts'
import {SyntheticInstanceGate,startHostedTestTransport} from './fixtures/hosted-profile-transport.mjs'
const root=process.env.MCP_HOSTED_TEST_ROOT
assert.ok(root&&resolve(root)===root)
assert.equal(readFileSync(join(root,'HOSTED_PROFILE_SYNTHETIC_8027132641'),'utf8'),'hosted-profile-synthetic-only-v1')
const target=new URL(process.env.ANALYTICS_QA_URL||'about:blank')
assert.equal(target.hostname,'127.0.0.1');assert.equal(target.pathname,'/analytics_qa');assert.ok(Number(target.port)>1024&&target.port!=='5432')
assert.equal(target.searchParams.get('sslmode'),'require');assert.equal(target.searchParams.get('sslaccept'),'strict');assert.equal(resolve(target.searchParams.get('sslcert')),join(root,'ca.crt'))
const origin='https://127.0.0.1:3244',issuer=origin+'/api/legalhub',resource=issuer+'/mcp',callback='https://127.0.0.1:19092/callback',sessionCookie='__Host-legalhub-mcp-session'
const db=new PrismaClient({datasourceUrl:target.href,log:[]}),privateTarget=new URL(target),contexts=[],clients=[],instances=new Map(),records=[]
privateTarget.pathname='/hosting_private_qa'
const roles={auth:'lh_auth_'+randomUUID().replaceAll('-',''),reader:'lh_reader_'+randomUUID().replaceAll('-',''),private:'lh_private_'+randomUUID().replaceAll('-',''),publisher:'lh_publisher_'+randomUUID().replaceAll('-','')}
const passwords=Object.fromEntries(Object.keys(roles).map(k=>[k,randomBytes(32).toString('hex')]))
const inherited=Object.fromEntries(Object.entries(process.env).filter(([k])=>/^(path|systemroot|windir|temp|tmp|localappdata|userprofile|home)$/i.test(k)))
let ledger,reader,publisher,authProbe,privateProbe,gateway,gate,baseProfile,baseEnv,primaryFailure,launches=0,revision=0
function psql(url,file,variables){
  const env={...inherited,PGHOST:url.hostname,PGPORT:url.port,PGUSER:decodeURIComponent(url.username),PGPASSWORD:decodeURIComponent(url.password),PGDATABASE:url.pathname.slice(1),PGSSLMODE:'verify-full',PGSSLROOTCERT:url.searchParams.get('sslcert')}
  const result=spawnSync(process.env.MCP_HOSTED_PSQL||'psql',['-X','-v','ON_ERROR_STOP=1',...variables.flatMap(v=>['-v',v]),'-f',file],{env,encoding:'utf8',timeout:20000,windowsHide:true})
  assert.equal(result.status,0,'Reviewed SQL profile refused; raw output suppressed')
}
function recordsWrite(){const file=join(root,'owned-hosted-processes.json'),temp=file+'.tmp';writeFileSync(temp,JSON.stringify(records),{flush:true});renameSync(temp,file)}
async function withProfileEnv(env,run){
  const previous={...process.env}
  try{for(const key of Object.keys(process.env))delete process.env[key];Object.assign(process.env,inherited,env,{NODE_ENV:'production',NEXT_TELEMETRY_DISABLED:'1'});return await run()}
  finally{for(const key of Object.keys(process.env))delete process.env[key];Object.assign(process.env,previous)}
}
async function roleCounts(){const rows=await db.$queryRaw`SELECT usename,count(*)::int AS n FROM pg_stat_activity WHERE usename IN (${roles.auth},${roles.reader},${roles.private},${roles.publisher}) GROUP BY usename`;return Object.fromEntries(Object.entries(roles).map(([label,name])=>[label,rows.find(r=>r.usename===name)?.n||0]))}
async function verifyBudget(max=2){const c=await roleCounts();assert.ok(c.auth<=max&&c.reader<=max&&c.private<=max*2&&c.publisher===0,'Actual sessions exceed admitted serving allocation');assert.ok(c.auth+c.reader<=max*2);return c}
async function stopInstance(id){
  const entry=instances.get(id);if(!entry)return;gateway.remove(id)
  const child=entry.child
  if(child.exitCode===null&&child.signalCode===null)await new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(Error('OWNED_PROFILE_NEXT_STOP_TIMEOUT')),20000);timer.unref();child.once('exit',()=>{clearTimeout(timer);resolve()});child.kill()})
  assert.ok(child.exitCode!==null||child.signalCode!==null,'Owned Next exit not observed')
  const remaining=instances.size-1,deadline=Date.now()+15000;let drained=false
  while(Date.now()<deadline){const c=await roleCounts();if(c.auth<=remaining&&c.reader<=remaining&&c.private<=remaining*2&&c.publisher===0){drained=true;break}await new Promise(r=>setTimeout(r,100))}
  assert.ok(drained,'Unknown termination: occupied admission slot retained')
  gate.release(entry.reservation,true);entry.record.active=false;instances.delete(id);recordsWrite()
}
async function stopAll(){for(const id of [...instances.keys()])await stopInstance(id)}
function profileEnv(profile,overrides={}){const env={...baseEnv,...overrides},next=structuredClone(profile);next.sharedDemoBindingSha256=createHash('sha256').update(env.SHARED_DEMO_BINDING).digest('hex');const raw=JSON.stringify(next);env.MCP_HOSTED_PROFILE=raw;env.MCP_HOSTED_PROFILE_SHA256=createHash('sha256').update(raw).digest('hex');return env}
async function startInstance(profile,overrides={}){
  const p=structuredClone(profile),revisionId='dpl_fixtureRevision'+String(++revision).padStart(8,'0');p.deploymentId=revisionId;p.ingress.deploymentId=revisionId;p.capacity.deploymentId=revisionId
  const env=profileEnv(p,overrides),config=hostedProfileConfig(env);assert.ok(config?.testTransport)
  gate=new SyntheticInstanceGate(root,createHash('sha256').update(Object.values(roles).sort().join('|')).digest('hex'),2)
  const reservation=gate.reserve(revisionId),port=3224+reservation.slot,id=reservation.token;let child
  try{
    const probe=createServer();await new Promise((resolve,reject)=>{probe.once('error',reject);probe.listen(port,'127.0.0.1',resolve)});await new Promise(resolve=>probe.close(resolve))
    const logFd=openSync(join(root,'owned-next-'+revisionId+'.log'),'wx',0o600)
    child=spawn(process.execPath,[resolve('node_modules/next/dist/bin/next'),'start','--hostname','127.0.0.1','--port',String(port)],{env:{...inherited,...env,NODE_ENV:'production',NEXT_TELEMETRY_DISABLED:'1'},windowsHide:true,stdio:['ignore',logFd,logFd]});closeSync(logFd);launches++
    const record={pid:child.pid,repo:process.cwd(),executable:process.execPath,port,startedAt:Date.now(),active:true};records.push(record);recordsWrite();instances.set(id,{child,reservation,record,env})
    await gateway.register(id,port,env);gateway.prefer(id)
    const deadline=Date.now()+30000;let ready=false,lastStatus=null
    while(Date.now()<deadline){if(child.exitCode!==null||child.signalCode!==null)break;try{const owner=execFileSync('pwsh',['-NoProfile','-NonInteractive','-Command',`@(Get-NetTCPConnection -LocalPort ${port} -State Listen -ErrorAction SilentlyContinue).OwningProcess`],{encoding:'utf8',timeout:3000,windowsHide:true}).trim();if(owner===String(child.pid)){lastStatus=(await fetch(origin+'/login',{signal:AbortSignal.timeout(1000)})).status;if(lastStatus===200){ready=true;break}}}catch{}await new Promise(r=>setTimeout(r,100))}
    gateway.prefer(null);if(!ready)console.log(JSON.stringify({event:'HOSTED_PROFILE_READY_REFUSED',httpStatus:lastStatus,childExited:child.exitCode!==null||child.signalCode!==null}));assert.ok(ready,'Owned dedicated Next profile not ready');return id
  }catch(error){gateway.prefer(null);if(!child)gate.release(reservation,true);throw error}
}
async function startFleet(profile=baseProfile,overrides={}){await startInstance(profile,overrides);await startInstance(profile,overrides)}
async function login(owner){
  const ctx=await request.newContext({storageState:{cookies:[{name:'auth-token',value:'unrelated-synthetic-CRM-cookie',domain:'127.0.0.1',path:'/',secure:true,httpOnly:true,sameSite:'Lax',expires:-1}],origins:[]}});contexts.push(ctx)
  const response=await ctx.post(origin+'/api/auth/login',{headers:{Origin:origin},data:{email:owner.email,password:owner.password}})
  assert.equal(response.status(),200);assert.equal((await response.json()).integrationReturn,'/settings/ai-connections')
  assert.match(response.headers()['set-cookie']||'',/__Host-legalhub-mcp-session=/);assert.match(response.headers()['set-cookie']||'',/;\s*Secure/i);assert.match(response.headers()['set-cookie']||'',/;\s*HttpOnly/i);assert.doesNotMatch(response.headers()['set-cookie']||'',/Domain=/i)
  assert.ok((await ctx.storageState()).cookies.some(c=>c.name==='auth-token'&&c.value==='unrelated-synthetic-CRM-cookie'));return ctx
}
async function authorize(ctx,client){
  const verifier=randomBytes(32).toString('base64url'),state=randomUUID(),params=new URLSearchParams({response_type:'code',client_id:client,redirect_uri:callback,scope:'analytics:read offline_access',resource,code_challenge:createHash('sha256').update(verifier).digest('base64url'),code_challenge_method:'S256',state})
  let response=await ctx.get(issuer+'/oauth/authorize?'+params,{maxRedirects:0});assert.equal(response.status(),303);assert.match(response.headers()['set-cookie']||'',/;\s*Secure/i)
  const consent=new URL(response.headers().location,origin);assert.equal(consent.origin,origin);assert.ok(consent.pathname.startsWith('/api/legalhub/consent/'))
  response=await ctx.get(consent.href);assert.equal(response.status(),200);const consentPage=await response.text();assert.match(consentPage,/SYNTHETIC ONLY/);const csrf=consentPage.match(/name="csrf" value="([^"]+)"/)[1]
  response=await ctx.post(consent.href,{headers:{Origin:origin},form:{csrf,decision:'allow'},maxRedirects:0});assert.equal(response.status(),303)
  const resume=new URL(response.headers().location,origin);assert.equal(resume.origin,origin);response=await ctx.get(resume.href,{maxRedirects:0});assert.equal(response.status(),303)
  const returned=new URL(response.headers().location);assert.equal(returned.origin,new URL(callback).origin);assert.equal(returned.searchParams.get('iss'),issuer);assert.equal(returned.searchParams.get('state'),state)
  response=await ctx.post(issuer+'/oauth/token',{form:{grant_type:'authorization_code',code:returned.searchParams.get('code'),code_verifier:verifier,redirect_uri:callback,client_id:client,resource}});assert.equal(response.status(),200);const grant=await response.json();assert.ok(grant.access_token);return grant
}
async function call(grant,name,args={}){const client=new Client({name:'hosted-profile-synthetic-not-vendor',version:'1'});try{await client.connect(new StreamableHTTPClientTransport(new URL(resource),{requestInit:{headers:{Authorization:'Bearer '+grant.access_token}}}));return await client.callTool({name,arguments:args})}finally{await client.close()}}
async function summary(grant,expected){
  const result=await call(grant,'analytics_summary',{month:'2026-11',metric:'summary'})
  assert.equal(result.isError,undefined)
  const data=result.structuredContent
  assert.equal(data.dataSource,'SYNTHETIC ONLY - NOT LIVE CRM DATA')
  assert.equal(data.month,'2026-11')
  assert.equal(data.asOf,'2026-12-15T12:00:00.000Z')
  assert.equal(data.from,'2026-10-31T23:00:00.000Z')
  assert.equal(data.toExclusive,'2026-11-30T23:00:00.000Z')
  assert.equal(data.privacy.minimumCell,5)
  assert.equal(data.metrics.leads_created.value,expected)
  assert.deepEqual(data.metrics.clients_created,{state:'suppressed',value:null})
  assert.doesNotMatch(JSON.stringify(result),/Artificial only|fixture-private|@example.test|organizationId|fullName/)
  return data
}
async function denied(grant){const result=await fetch(resource,{method:'POST',headers:{'Content-Type':'application/json',Accept:'application/json, text/event-stream',Authorization:'Bearer '+grant.access_token},body:JSON.stringify({jsonrpc:'2.0',id:1,method:'initialize',params:{protocolVersion:'2025-03-26',capabilities:{},clientInfo:{name:'synthetic-fixture',version:'1'}}})});assert.equal(result.status,401);assert.equal((await result.json()).error,'invalid_token')}
async function freshQuotaWindow(){
  const [clock]=await ledger.$queryRaw`SELECT EXTRACT(SECOND FROM clock_timestamp())::double precision AS seconds`
  const remaining=60-clock.seconds
  if(remaining<40)await new Promise(r=>setTimeout(r,Math.ceil((remaining+.1)*1000)))
  // Sole freshly marked synthetic database; this separate owner reset is never a runtime permission.
  await ledger.$executeRaw`DELETE FROM mcp_private."Quota"`
  return (await ledger.$queryRaw`SELECT date_trunc('minute',statement_timestamp())::text AS minute`)[0].minute
}
async function assertQuotaMinute(minute){assert.equal((await ledger.$queryRaw`SELECT date_trunc('minute',statement_timestamp())::text AS minute`)[0].minute,minute,'Quota proof must stay inside one actual DB minute')}
async function connections(ctx){const response=await ctx.get(origin+'/api/mcp-connections');assert.equal(response.status(),200);return (await response.json()).connections}

try{
  const [schema]=await db.$queryRaw`SELECT count(*)::int AS n FROM public._prisma_migrations WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL`;assert.equal(schema.n,55)
  const [noWorker]=await db.$queryRaw`SELECT to_regclass('public."DocumentCleanupJob"')::text AS present`;assert.equal(noWorker.present,null)
  const [present]=await db.$queryRaw`SELECT 1 FROM pg_database WHERE datname='hosting_private_qa'`;assert.equal(present,undefined)
  await db.$executeRawUnsafe('CREATE DATABASE hosting_private_qa');ledger=new PrismaClient({datasourceUrl:privateTarget.href,log:[]})
  for(const [label,name] of Object.entries(roles))await db.$executeRawUnsafe(`CREATE ROLE "${name}" LOGIN CONNECTION LIMIT ${label==='publisher'?1:label==='private'?4:2} PASSWORD '${passwords[label]}' NOINHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS`)
  const legacy=JSON.parse(readFileSync('tests/fixtures/crm-rls-baseline.json','utf8'))
  for(const name of legacy.tables){assert.match(name,/^[A-Za-z_][A-Za-z0-9_]*$/);await db.$executeRawUnsafe(`ALTER TABLE public."${name}" ENABLE ROW LEVEL SECURITY`)}
  psql(target,'scripts/security/mcp-crm-reader.sql',['reader_role='+roles.reader]);psql(target,'scripts/security/crm-analytics-reader-rls-profile.sql',['reader_role='+roles.reader]);psql(target,'scripts/security/mcp-web-auth-reader.sql',['auth_role='+roles.auth]);psql(privateTarget,'scripts/security/mcp-private-store.sql',['runtime_role='+roles.private,'publisher_role='+roles.publisher])
  const urls={}
  for(const label of Object.keys(roles)){const url=new URL(label==='private'||label==='publisher'?privateTarget:target);url.username=roles[label];url.password=passwords[label];url.searchParams.set('connection_limit','1');urls[label]=url.href}
  reader=new PrismaClient({datasourceUrl:urls.reader,log:[]});publisher=new PrismaClient({datasourceUrl:urls.publisher,log:[]});authProbe=new PrismaClient({datasourceUrl:urls.auth,log:[]});privateProbe=new PrismaClient({datasourceUrl:urls.private,log:[]});clients.push(reader,publisher,authProbe,privateProbe)
  const owners=[],hashes=new Map()
  for(const count of [10,5]){
    const org=await db.organization.create({data:{name:'Artificial pilot only',slug:'synthetic-'+randomUUID()}})
    const password=randomBytes(32).toString('base64url'),user=await db.user.create({data:{organizationId:org.id,role:'admin',name:'Synthetic designated representative',email:randomUUID()+'@example.test',password:await bcrypt.hash(password,10)}})
    await db.lead.createMany({data:Array.from({length:count},()=>({organizationId:org.id,fullName:'Artificial only',createdAt:new Date('2026-11-10Z'),source:'manual',status:'Новый'}))})
    await db.client.create({data:{organizationId:org.id,firstName:'fixture-private',lastName:'protected',createdAt:new Date('2026-11-12Z')}})
    const expected=await db.lead.count({where:{organizationId:org.id,createdAt:{gte:new Date('2026-10-31T23:00Z'),lt:new Date('2026-11-30T23:00Z')}}})
    assert.equal(expected,count)
    owners.push({...user,password,expected});await createAnalyticsService(reader,new PostgresAnalyticsReleaseStore(publisher),()=>new Date('2026-12-15T12:00Z')).query({id:user.id,organizationId:org.id,sessionVersion:0},{month:'2026-11',metric:'summary'})
    const [row]=await ledger.$queryRaw`SELECT payload FROM analytics_private."Release" WHERE organization=${org.id} AND month='organization-v2'`;hashes.set(org.id,releaseDigest(org.id,'organization-v2',row.payload))
  }
  await publisher.$disconnect();await db.$executeRawUnsafe(`ALTER ROLE "${roles.publisher}" NOLOGIN`)
  const identity=async client=>(await client.$queryRaw`SELECT current_database() AS name,(SELECT oid::text FROM pg_database WHERE datname=current_database()) AS oid,(SELECT system_identifier::text FROM pg_control_system()) AS cluster,current_setting('max_connections')::int AS max,current_setting('superuser_reserved_connections')::int+COALESCE(current_setting('reserved_connections',true),'0')::int AS reserved`)[0]
  const crm=await identity(db),priv=await identity(ledger),caHash=createHash('sha256').update(readFileSync(join(root,'ca.crt'))).digest('hex'),projectId='prj_synthetic8027132641',deploymentId='dpl_synthetic8027132641',demoBinding='synthetic-shared-demo:99999'
  const privateKey=generateKeyPairSync('rsa',{modulusLength:2048}).privateKey.export({format:'jwk'});Object.assign(privateKey,{kid:randomUUID(),alg:'RS256',use:'sig'})
  baseProfile={version:2,issuer,projectId,deploymentId,environment:'preview',sharedDemoBindingSha256:createHash('sha256').update(demoBinding).digest('hex'),ingress:{kind:'vercel',projectId,deploymentId,environment:'preview'},crm:{targetHash:physicalTargetHash(crm.name,crm.oid,crm.cluster),routeHash:hostedRouteHash(urls.reader),authRole:roles.auth,readerRole:roles.reader,authCaSha256:caHash,readerCaSha256:caHash},private:{targetHash:physicalTargetHash(priv.name,priv.oid,priv.cluster),routeHash:hostedRouteHash(urls.private),role:roles.private,caSha256:caHash},publisher:{role:roles.publisher},pilots:owners.map(u=>({organization:u.organizationId,consentActorId:u.id,consentReference:'synthetic-explicit-representative-consent',releaseHash:hashes.get(u.organizationId)})),clients:['synthetic-chatgpt-profile','synthetic-claude-profile'].map((client_id,i)=>({client_id,redirect_uris:[callback,i?'https://claude.ai/api/mcp/auth_callback':'https://chatgpt.com/connector_platform_oauth_redirect'],response_types:['code'],grant_types:['authorization_code','refresh_token'],token_endpoint_auth_method:'none'}))}
  baseProfile.capacity={status:'verified',mechanism:'hard-instance-admission-v1',admissionScope:'credential-set-all-revisions',reference:'owned-synthetic-shared-durable-instance-gate',verifiedAt:new Date(Date.now()-1000).toISOString(),expiresAt:new Date(Date.now()+20*60000).toISOString(),projectId,deploymentId,hardMaxInstances:2,instanceUnit:'node-runtime-isolate',authPool:1,readerPool:1,privatePool:2,publisherPool:1,publisherInstances:0,crmAllocation:4,privateAllocation:4,crmServerMaxConnections:crm.max,privateServerMaxConnections:priv.max,authRoleLimit:2,readerRoleLimit:2,privateRoleLimit:4,publisherRoleLimit:1,crmClusterHash:hostedClusterHash(crm.cluster),privateClusterHash:hostedClusterHash(priv.cluster),crmTargetHash:baseProfile.crm.targetHash,privateTargetHash:baseProfile.private.targetHash,crmRouteHash:baseProfile.crm.routeHash,privateRouteHash:baseProfile.private.routeHash,crmReservedConnections:crm.reserved,privateReservedConnections:priv.reserved,crmHeadroom:8,privateHeadroom:8}
  baseEnv={DATABASE_URL:'postgresql://synthetic@127.0.0.1:1/never_connect',MCP_ENABLED:'true',MCP_HOSTING_MODE:'hosted-profile-v2',MCP_DATA_MODE:'synthetic',MCP_HOSTED_PROFILE_MODE:'dedicated-readonly-v1',MCP_HOSTED_AUTH_DATABASE_URL:urls.auth,MCP_ANALYTICS_DATABASE_URL:urls.reader,MCP_PRIVATE_DATABASE_URL:urls.private,MCP_HOSTED_SESSION_SECRET:randomBytes(48).toString('base64url'),MCP_HOSTED_INGRESS_KEY:randomBytes(48).toString('base64url'),MCP_HOSTED_TEST_TRANSPORT_SECRET:randomBytes(48).toString('base64url'),MCP_HOSTED_TEST_ROOT:root,SHARED_DEMO_BINDING:demoBinding,NODE_EXTRA_CA_CERTS:join(root,'ca.crt'),MCP_COOKIE_KEYS:JSON.stringify([randomBytes(48).toString('base64url')]),MCP_JWKS:JSON.stringify({keys:[privateKey]}),MCP_PRIVATE_KEY:randomBytes(32).toString('base64')}
  const env=profileEnv(baseProfile),config=hostedProfileConfig(env)
  assert.equal(config.issuer,issuer);assert.equal(config.budget.servingCrm,4);assert.equal(config.budget.servingPrivate,4)
  for(const mutate of [p=>p.capacity.status='unknown',p=>p.capacity.expiresAt=new Date(0).toISOString(),p=>p.capacity.hardMaxInstances=3,p=>p.capacity.crmAllocation=29,p=>p.capacity.admissionScope='one-revision',p=>p.crm.targetHash=p.private.targetHash]){const changed=structuredClone(baseProfile);mutate(changed);assert.throws(()=>hostedProfileConfig(profileEnv(changed)),/CONFIGURATION_REFUSED/)}
  for(const change of [{DATABASE_URL:target.href},{JWT_SECRET:'real-app-input-forbidden'},{VERCEL:'1'}])assert.throws(()=>hostedProfileConfig({...env,...change}),/CONFIGURATION_REFUSED/)
  await withProfileEnv(env,async()=>{
    for(const [kind,client] of [['auth',authProbe],['reader',reader],['private',privateProbe]])await client.$transaction(async tx=>{
      if(kind!=='private')await tx.$executeRawUnsafe('SET TRANSACTION READ ONLY')
      let query=0
      const observed=new Proxy(tx,{get(target,key){if(key==='$queryRaw')return async(...args)=>{query++;try{const rows=await target.$queryRaw(...args);console.log(JSON.stringify({event:'HOSTED_PROFILE_SESSION_DIAGNOSTIC',kind,query,rows:rows.length}));return rows}catch(error){console.log(JSON.stringify({event:'HOSTED_PROFILE_SESSION_SQL_REFUSAL',kind,query,sqlstate:error?.meta?.code,code:error?.code}));throw error}};const value=Reflect.get(target,key);return typeof value==='function'?value.bind(target):value}})
      await assertHostedProfileSession(observed,kind,config)
    },{timeout:10000})
    const mismatchedProfile=structuredClone(baseProfile);mismatchedProfile.crm.targetHash='a'.repeat(64);mismatchedProfile.capacity.crmTargetHash='a'.repeat(64)
    const mismatchEnv=profileEnv(mismatchedProfile),mismatch=hostedProfileConfig(mismatchEnv)
    await withProfileEnv(mismatchEnv,()=>assert.rejects(authProbe.$transaction(async tx=>{await tx.$executeRawUnsafe('SET TRANSACTION READ ONLY');await assertHostedProfileSession(tx,'auth',mismatch)}),/ATTESTATION_REFUSED/))
    await db.$executeRawUnsafe(`ALTER ROLE "${roles.publisher}" LOGIN`)
    try{
      await assert.rejects(privateProbe.$transaction(tx=>assertHostedProfileSession(tx,'private',config)),/ATTESTATION_REFUSED/)
      await publisher.$queryRaw`SELECT 1`;await db.$executeRawUnsafe(`ALTER ROLE "${roles.publisher}" NOLOGIN`)
      await assert.rejects(privateProbe.$transaction(tx=>assertHostedProfileSession(tx,'private',config)),/ATTESTATION_REFUSED/)
    }finally{await publisher.$disconnect();await db.$executeRawUnsafe(`ALTER ROLE "${roles.publisher}" NOLOGIN`)}
  })
  const badUrl=new URL(urls.auth);badUrl.searchParams.set('sslcert',join(root,'wrong-ca.crt'));const bad=new PrismaClient({datasourceUrl:badUrl.href,log:[]})
  try{await assert.rejects(bad.$queryRaw`SELECT 1`,e=>e.code==='P1011'||e.errorCode==='P1011'||/certificate|сертифик|certyfikat|certificat|zertifikat|schannel|untrusted root/i.test(String(e.message)))}finally{await bad.$disconnect()}
  for(const client of clients)await client.$disconnect();assert.deepEqual(await roleCounts(),{auth:0,reader:0,private:0,publisher:0})
  gateway=await startHostedTestTransport(root)
  await startFleet(baseProfile,{MCP_ENABLED:'false'});const disabled=await fetch(resource);console.log(JSON.stringify({event:'HOSTED_PROFILE_DISABLED_STATUS',status:disabled.status}));assert.equal(disabled.status,404)
  await stopAll();await startFleet()
  const started=launches;assert.throws(()=>new SyntheticInstanceGate(root,createHash('sha256').update(Object.values(roles).sort().join('|')).digest('hex'),2).reserve('dpl_thirdUnadmitted802713'),/CAPACITY_REFUSED/);assert.equal(launches,started)
  for(const path of ['/dashboard','/api/clients','/api/auth/register','/api/internal/notifications','/_next/image'])assert.equal((await fetch(origin+path,{redirect:'manual'})).status,404)
  for(const path of ['/login','/api/auth/login','/api/auth/logout','/api/auth/me','/api/mcp-connections','/api/legalhub/mcp'])assert.equal((await fetch('http://127.0.0.1:3224'+path,{redirect:'manual',headers:{host:'127.0.0.1:3244','x-forwarded-host':'127.0.0.1:3244','x-forwarded-proto':'https','x-legalhub-hosted-proof':'forged','x-legalhub-hosted-stamp':String(Date.now())}})).status,403)
  const tlsAttempt=options=>new Promise((resolve,reject)=>{const req=httpsRequest({hostname:'127.0.0.1',port:3244,path:'/login',method:'GET',...options},response=>{response.resume();resolve(response.statusCode)});req.setTimeout(3000,()=>req.destroy(Error('SYNTHETIC_HTTPS_TIMEOUT')));req.on('error',reject);req.end()})
  await assert.rejects(tlsAttempt({ca:readFileSync(join(root,'wrong-ca.crt'))}),e=>/CERT|SELF_SIGNED|UNABLE_TO_VERIFY|UNABLE_TO_GET_ISSUER/.test(e.code||''));await assert.rejects(tlsAttempt({ca:readFileSync(join(root,'ca.crt')),servername:'wrong.synthetic.invalid'}),e=>e.code==='ERR_TLS_CERT_ALTNAME_INVALID')
  const discovery=await(await fetch(origin+'/.well-known/oauth-authorization-server/api/legalhub')).json();assert.equal(discovery.issuer,issuer);assert.equal(discovery.token_endpoint,issuer+'/oauth/token')
  const alternate={email:randomUUID()+'@example.test',password:randomBytes(32).toString('base64url')}
  await db.user.create({data:{organizationId:owners[0].organizationId,role:'admin',name:'Unpinned admin',email:alternate.email,password:await bcrypt.hash(alternate.password,10)}})
  const unpinned=await request.newContext();contexts.push(unpinned)
  assert.equal((await unpinned.post(origin+'/api/auth/login',{headers:{Origin:origin},data:alternate})).status(),401)
  const sessions=[],tokens=[]
  for(let i=0;i<owners.length;i++){
    const ctx=await login(owners[i]);sessions.push(ctx);assert.equal((await ctx.post(origin+'/api/mcp-connections',{headers:{Origin:origin},data:{action:'configure',enabled:true}})).status(),403)
    assert.equal((await ctx.post(origin+'/api/mcp-connections',{headers:{Origin:origin},data:{action:'configure',enabled:true,acknowledged:true}})).status(),200)
    tokens.push(await authorize(ctx,baseProfile.clients[i].client_id));assert.match((await call(tokens[i],'analytics_catalog')).structuredContent.dataSource,/SYNTHETIC ONLY/);await summary(tokens[i],owners[i].expected)
  }
  const override=await call(tokens[1],'analytics_summary',{month:'2026-11',metric:'summary',organizationId:owners[0].organizationId})
  assert.ok(override.isError&&!override.structuredContent)
  // A later CRM insert must not silently change a preapproved aggregate.
  await db.lead.create({data:{organizationId:owners[0].organizationId,fullName:'fixture-private',createdAt:new Date('2026-11-20Z'),source:'manual'}})
  await summary(tokens[0],owners[0].expected)
  const measured=await verifyBudget();assert.equal(measured.auth,2);assert.equal(measured.reader,2);assert.ok(measured.private>=2&&measured.private<=4)
  console.log(JSON.stringify({event:'HOSTED_PROFILE_BUDGET_PASS',admittedInstances:2,excessRefusedBeforeSpawn:true,measured,crmBound:4,privateBound:4,publisherServing:0,allRevisionsGate:true,liveCapacityAttested:false}))
  const concurrent=await Promise.allSettled([summary(tokens[0],10),summary(tokens[1],5),summary(tokens[0],10)])
  assert.ok(concurrent.some(r=>r.status==='fulfilled'),'Concurrent calls cannot all be permanently starved');await verifyBudget()
  for(const [grant,revoke] of [[`GRANT SELECT ("createdAt") ON public."User" TO "${roles.auth}"`,`REVOKE SELECT ("createdAt") ON public."User" FROM "${roles.auth}"`],[`ALTER ROLE "${roles.auth}" INHERIT`,`ALTER ROLE "${roles.auth}" NOINHERIT`]]){await db.$executeRawUnsafe(grant);try{assert.equal((await sessions[0].post(origin+'/api/auth/login',{headers:{Origin:origin},data:{email:owners[0].email,password:owners[0].password}})).status(),503)}finally{await db.$executeRawUnsafe(revoke)}}

  const also=await authorize(await login(owners[0]),baseProfile.clients[1].client_id),aRows=await connections(sessions[0]),bRows=await connections(sessions[1]),toRevoke=aRows.find(r=>r.client===baseProfile.clients[1].client_id)
  assert.equal(aRows.length,2);assert.equal(bRows.length,1);assert.ok(toRevoke&&!bRows.some(r=>r.id===toRevoke.id));assert.deepEqual(await summary(also,10),await summary(tokens[0],10))
  const revoke={headers:{Origin:origin},data:{action:'revoke',id:toRevoke.id}}
  assert.equal((await sessions[1].post(origin+'/api/mcp-connections',revoke)).status(),200);assert.ok((await connections(sessions[0])).every(r=>!r.revoked))
  for(const restriction of [{role:'employee'},{restrictedAccess:true},{sessionVersion:1}]){await db.user.update({where:{id:owners[0].id},data:restriction});try{assert.equal((await sessions[0].get(origin+'/api/mcp-connections')).status(),403);await denied(also);await summary(tokens[1],5)}finally{await db.user.update({where:{id:owners[0].id},data:{role:'admin',restrictedAccess:false,sessionVersion:0}})}}
  const [writer,observer]=instances.keys()
  assert.ok(writer&&observer&&writer!==observer)
  try{
    gateway.prefer(observer)
    await summary(also,owners[0].expected)
    gateway.prefer(writer)
    assert.equal((await sessions[0].post(origin+'/api/mcp-connections',revoke)).status(),200)
    gateway.prefer(observer)
    await denied(also)
    await summary(tokens[0],owners[0].expected)
  }finally{gateway.prefer(null)}
  console.log('NEXT_METRICS_CROSS_REVISION_PASS')
  const old=[...instances.keys()][0];await stopInstance(old);await startInstance(baseProfile);await summary(tokens[0],10);await verifyBudget()
  const changed=structuredClone(baseProfile);changed.pilots[0].consentReference='new-synthetic-reviewed-reference'
  await stopAll();await startFleet(changed)
  assert.equal((await(await sessions[0].get(origin+'/api/mcp-connections')).json()).enabled,false);await assert.rejects(call(tokens[0],'analytics_catalog'));assert.equal((await call(tokens[1],'analytics_catalog')).isError,undefined)
  await stopAll();await startFleet();await summary(tokens[0],10);await denied(also)
  const [release]=await ledger.$queryRaw`SELECT payload FROM analytics_private."Release" WHERE organization=${owners[0].organizationId}`
  await ledger.$executeRaw`UPDATE analytics_private."Release" SET payload=jsonb_set(payload,'{asOf}','"2026-12-15T12:00:01.000Z"') WHERE organization=${owners[0].organizationId}`;assert.equal((await call(tokens[0],'analytics_summary',{month:'2026-11',metric:'summary'})).isError,true)
  await ledger.$executeRaw`DELETE FROM analytics_private."Release" WHERE organization=${owners[0].organizationId}`;assert.equal((await call(tokens[0],'analytics_summary',{month:'2026-11',metric:'summary'})).isError,true)
  assert.equal((await ledger.$queryRaw`SELECT count(*)::int AS n FROM analytics_private."Release" WHERE organization=${owners[0].organizationId}`)[0].n,0)
  await ledger.$executeRaw`INSERT INTO analytics_private."Release" (organization,month,payload) VALUES (${owners[0].organizationId},'organization-v2',${JSON.stringify(release.payload)}::jsonb)`
  const b=(await connections(sessions[1]))[0];await sessions[1].post(origin+'/api/mcp-connections',{headers:{Origin:origin},data:{action:'revoke',id:b.id}});await denied(tokens[1])
  const markedToken=await new SignJWT({id:owners[0].id,organizationId:owners[0].organizationId,sessionVersion:0,role:'admin',sharedDemo:true}).setProtectedHeader({alg:'HS256'}).setIssuedAt().setExpirationTime('5m').sign(new TextEncoder().encode(baseEnv.MCP_HOSTED_SESSION_SECRET))
  const marked=await request.newContext({extraHTTPHeaders:{Cookie:sessionCookie+'='+markedToken}});contexts.push(marked);assert.equal((await marked.get(origin+'/api/mcp-connections')).status(),403)
  const markedPage=await marked.get(origin+'/settings/ai-connections',{maxRedirects:0});assert.ok([303,307,308].includes(markedPage.status()));assert.equal(new URL(markedPage.headers().location,origin).origin,origin)
  assert.throws(()=>hostedProfileConfig(profileEnv(baseProfile,{SHARED_DEMO_BINDING:owners[0].organizationId+':'+owners[0].id})),/CONFIGURATION_REFUSED/)
  const attempts=await request.newContext();contexts.push(attempts)
  const accountMinute=await freshQuotaWindow()
  for(let i=0;i<10;i++)assert.equal((await attempts.post(origin+'/api/auth/login',{headers:{Origin:origin},data:{email:owners[0].email,password:'intentionally-wrong-synthetic-password'}})).status(),401)
  const accountStatuses=[]
  for(let i=0;i<2;i++)accountStatuses.push((await attempts.post(origin+'/api/auth/login',{headers:{Origin:origin},data:{email:owners[0].email,password:'intentionally-wrong-synthetic-password'}})).status())
  console.log(JSON.stringify({event:'HOSTED_PROFILE_ACCOUNT_QUOTA_STATUSES',statuses:accountStatuses}))
  await assertQuotaMinute(accountMinute);assert.deepEqual(accountStatuses,[429,429])
  const globalMinute=await freshQuotaWindow()
  for(let i=0;i<30;i++)assert.equal((await attempts.post(origin+'/api/auth/login',{headers:{Origin:origin},data:{email:'absent-'+i+'@example.test',password:'intentionally-wrong-synthetic-password'}})).status(),401)
  const globalStatuses=[]
  for(let i=0;i<2;i++)globalStatuses.push((await attempts.post(origin+'/api/auth/login',{headers:{Origin:origin},data:{email:'absent-overflow-'+i+'@example.test',password:'intentionally-wrong-synthetic-password'}})).status())
  console.log(JSON.stringify({event:'HOSTED_PROFILE_GLOBAL_QUOTA_STATUSES',statuses:globalStatuses}))
  await assertQuotaMinute(globalMinute);assert.deepEqual(globalStatuses,[429,429])
  await ledger.$executeRaw`DELETE FROM mcp_private."Quota"`
  console.log('HOSTED_PROFILE_LOGIN_QUOTA_PASS actual cross-instance account10/global30 then429 on both instances inside stable DB minute; only owned synthetic ledger counters reset between phases; no WAF assumption')
  await runHostedProfileBrowserRelay({root,origin,issuer,resource,callback,sessionCookie,owners,clients:baseProfile.clients,summary,denied})
  const logout=await login(owners[0]);assert.equal((await logout.post(origin+'/api/auth/logout',{headers:{Origin:'https://wrong.invalid'}})).status(),403);assert.equal((await logout.post(origin+'/api/auth/logout',{headers:{Origin:origin}})).status(),200)
  const cookies=(await logout.storageState()).cookies;assert.ok(!cookies.some(c=>c.name===sessionCookie));assert.ok(cookies.some(c=>c.name==='auth-token'&&c.value==='unrelated-synthetic-CRM-cookie'))
  const loggedOut=await logout.get(origin+'/api/auth/me',{maxRedirects:0});assert.ok([303,307,308,401].includes(loggedOut.status()));if(loggedOut.status()!==401)assert.equal(new URL(loggedOut.headers().location,origin).origin,origin)
  await sessions[0].post(origin+'/api/mcp-connections',{headers:{Origin:origin},data:{action:'configure',enabled:false}});await denied(tokens[0]);await verifyBudget()
  const journal=await ledger.$queryRaw`SELECT tool,outcome,count(*)::int AS count FROM mcp_private."Journal" GROUP BY tool,outcome ORDER BY tool,outcome`
  for(const tool of ['analytics_catalog','analytics_summary'])assert.ok(journal.some(r=>r.tool===tool&&r.outcome==='allowed'&&r.count>0))
  console.log(JSON.stringify({event:'HOSTED_PROFILE_JOURNAL_AGGREGATE',rows:journal}))
  console.log('NEXT_METRICS_CRM_PASS sealed=true labeled=true suppression=true overrideRefused=true')
  console.log('HOSTED_PROFILE_SYNTHETIC_PASS actual deployable auth/target/role/capacity/ingress code through verified test transport; two admitted revisions; tools10/5; privacy/pins/demo/PKCE/revocation/restart. No hosted/vendor/Production proof.')
}catch(error){primaryFailure=error;console.log(JSON.stringify({event:'HOSTED_PROFILE_PRIMARY_REFUSAL',errorClass:error?.constructor?.name,actualNumber:typeof error?.actual==='number'&&Number.isFinite(error.actual)?error.actual:undefined,expectedNumber:typeof error?.expected==='number'&&Number.isFinite(error.expected)?error.expected:undefined,code:typeof error?.code==='string'?error.code:undefined,sqlstate:error?.meta?.code,site:String(error?.stack||'').split('\n').find(line=>line.includes('/tests/')||line.includes('\\tests\\'))?.replace(/file:\/\/\/.*\/tests\//,'tests/')}));throw error}
finally{
  const errors=[];const clean=async(label,action)=>{try{await action()}catch{errors.push(label)}}
  for(const ctx of contexts)await clean('context-close',()=>ctx.dispose())
  await clean('stop-fleet',stopAll);await clean('close-transport',()=>gateway?.close())
  for(const client of clients)await clean('client-disconnect',()=>client.$disconnect())
  await clean('ledger-disconnect',()=>ledger?.$disconnect());await clean('owner-disconnect',()=>db.$disconnect())
  if(errors.length){console.log(JSON.stringify({event:'HOSTED_PROFILE_OWNED_CLEANUP_REFUSAL',steps:errors}));if(!primaryFailure)throw Error('HOSTED_PROFILE_CLEANUP_REFUSED')}
}
