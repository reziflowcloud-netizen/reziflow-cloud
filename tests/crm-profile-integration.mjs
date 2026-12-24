// Fresh SYNTHETIC-only PostgreSQL/Prisma setup, rollback and actual serving helpers.
import assert from 'node:assert/strict'
import {createHash,randomBytes,randomUUID,generateKeyPairSync} from 'node:crypto'
import {readFileSync,writeFileSync} from 'node:fs'
import {join,resolve} from 'node:path'
import {spawnSync} from 'node:child_process'
import {registerHooks} from 'node:module'
import {PrismaClient} from '@prisma/client'
import bcrypt from 'bcryptjs'
import {createAnalyticsService} from '../src/lib/analytics/service.ts'
import {hostedProfileConfig,physicalTargetHash,hostedRouteHash,hostedClusterHash} from '../src/lib/mcp/hostedProfile.mjs'
import {prepareCrmPilotProfiles,createCrmPilotClients,crmProfilesFromHostedConfig,assertNamedCrmPilotAdmin,assertNamedCrmReadResult} from '../src/lib/mcp/crmPilotProfiles.ts'
const hooks=registerHooks({resolve(id,context,next){
 if(id==='next/headers')return next(id+'.js',context)
 if(id.startsWith('.')&&context.parentURL?.endsWith('.ts')&&!/\.[cm]?[jt]sx?$/.test(id))return next(id+'.ts',context)
 return next(id,context)
}})
const {hostedProcessClients}=await import('../src/lib/mcp/hostedProfileClients.ts')
const {hostedProfileAuthRead}=await import('../src/lib/mcp/hostedProfileAuth.ts')
const {guardedHostedClient,assertHostedProfileSession}=await import('../src/lib/mcp/hostedProfileAttestation.ts')
hooks.deregister()
const sha=value=>createHash('sha256').update(value).digest('hex')
const root=process.env.MCP_CRM_PROFILE_TEST_ROOT
assert.ok(root&&resolve(root)===root)
assert.equal(readFileSync(join(root,'CRM_PROFILES_SYNTHETIC_8031920168'),'utf8'),'crm-profiles-synthetic-only-v1')
writeFileSync(join(root,'HOSTED_PROFILE_SYNTHETIC_8027132641'),'hosted-profile-synthetic-only-v1',{flag:'wx'})
const target=new URL(process.env.ANALYTICS_QA_URL||'about:blank')
assert.equal(target.hostname,'127.0.0.1');assert.equal(target.pathname,'/analytics_qa')
assert.ok(Number(target.port)>1024&&target.port!=='5432')
const privateTarget=new URL(target);privateTarget.pathname='/hosting_private_qa'
const db=new PrismaClient({datasourceUrl:target.href,log:[]})
const roles=Object.fromEntries(['auth','reader','private','publisher'].map(k=>[k,'lh_crm_'+k+'_'+randomUUID().replaceAll('-','')]))
const passwords=Object.fromEntries(Object.keys(roles).map(k=>[k,randomBytes(32).toString('hex')]))
const plainSystem=Object.fromEntries(Object.entries(process.env).filter(([k])=>/^(path|systemroot|windir|temp|tmp|localappdata|userprofile|home)$/i.test(k)))
let ledger,clients,authProbe,readerProbe,privateProbe
const checks=[]
function pass(name){checks.push(name);console.log(JSON.stringify({event:'CRM_PROFILE_CHECK',name,status:'PASS'}))}
function psql(file,vars,expect=true,url=target){
 const env={...plainSystem,PGHOST:url.hostname,PGPORT:url.port,PGUSER:decodeURIComponent(url.username),PGPASSWORD:decodeURIComponent(url.password),PGDATABASE:url.pathname.slice(1),PGSSLMODE:'verify-full',PGSSLROOTCERT:target.searchParams.get('sslcert')}
 const r=spawnSync(process.env.MCP_HOSTED_PSQL||'psql',['-X','-v','ON_ERROR_STOP=1',...vars.flatMap(x=>['-v',x]),'-f',file],{env,encoding:'utf8',timeout:20000,windowsHide:true})
 assert.equal(r.status===0,expect,'Review-only SQL outcome refused; output suppressed')
}
async function snapshot(){
 const columns=await db.$queryRaw`SELECT r.rolname,a.attrelid::text AS relation,a.attname,has_column_privilege(r.oid,a.attrelid,a.attnum,'SELECT') AS read FROM pg_roles r CROSS JOIN pg_attribute a JOIN pg_class c ON c.oid=a.attrelid WHERE r.rolname IN (${roles.auth},${roles.reader}) AND c.relnamespace='public'::regnamespace AND a.attnum>0 AND NOT a.attisdropped ORDER BY r.rolname,a.attrelid,a.attnum`
 const policies=await db.$queryRaw`SELECT tablename,policyname,roles::text,qual FROM pg_policies WHERE schemaname='public' AND policyname LIKE 'legalhub_crm_pilot_%' OR policyname='legalhub_reader_v1' ORDER BY tablename,policyname`
 const attrs=await db.$queryRaw`SELECT rolname,rolcanlogin,rolconnlimit FROM pg_roles WHERE rolname IN (${roles.auth},${roles.reader}) ORDER BY rolname`
 const directMetadata=await db.$queryRaw`SELECT r.rolname,'schema' AS kind,a.privilege_type FROM pg_namespace n CROSS JOIN LATERAL aclexplode(n.nspacl) a JOIN pg_roles r ON r.oid=a.grantee WHERE n.nspname='public' AND r.rolname IN (${roles.auth},${roles.reader}) UNION ALL SELECT r.rolname,'function' AS kind,a.privilege_type FROM pg_proc p CROSS JOIN LATERAL aclexplode(p.proacl) a JOIN pg_roles r ON r.oid=a.grantee WHERE p.oid='pg_catalog.pg_control_system()'::regprocedure AND r.rolname IN (${roles.auth},${roles.reader}) ORDER BY 1,2,3`
 return sha(JSON.stringify({columns,policies,attrs,directMetadata}))
}
async function columnCount(role){const [r]=await db.$queryRaw`SELECT count(*)::int AS n FROM pg_attribute a JOIN pg_class c ON c.oid=a.attrelid WHERE c.relnamespace='public'::regnamespace AND a.attnum>0 AND NOT a.attisdropped AND has_column_privilege(${role},c.oid,a.attnum,'SELECT')`;return r.n}
async function businessSnapshot(){
 const tables=await db.$queryRaw`SELECT tablename FROM pg_tables WHERE schemaname='public' ORDER BY tablename`
 const values=[]
 for(const row of tables){assert.match(row.tablename,/^[A-Za-z_][A-Za-z0-9_]*$/);const [r]=await db.$queryRawUnsafe(`SELECT md5(COALESCE(jsonb_agg(data ORDER BY data)::text,'[]')) AS digest FROM (SELECT to_jsonb(t) AS data FROM public."${row.tablename}" t) q`);values.push([row.tablename,r.digest])}
 return sha(JSON.stringify(values))
}
async function roleLogin(role){const [r]=await db.$queryRaw`SELECT rolcanlogin FROM pg_roles WHERE rolname=${role}`;return r.rolcanlogin}
async function physical(client){const [r]=await client.$queryRaw`SELECT current_database() AS database,(SELECT oid::text FROM pg_database WHERE datname=current_database()) AS oid,(SELECT system_identifier::text FROM pg_control_system()) AS cluster,current_setting('max_connections')::int AS maximum,current_setting('superuser_reserved_connections')::int+COALESCE(current_setting('reserved_connections',true),'0')::int AS reserved`;return {...r,hash:physicalTargetHash(r.database,r.oid,r.cluster)}}
async function loginAttempt(url){const probe=new PrismaClient({datasourceUrl:url,log:[]});try{await probe.$queryRaw`SELECT current_user`;return 'CONNECTED'}catch(error){const safeCode=error?.code??error?.errorCode;console.log(JSON.stringify({event:'CRM_STAGED_LOGIN_REFUSED',driverCode:typeof safeCode==='string'&&/^P[0-9]{4}$/.test(safeCode)?safeCode:null,errorClass:error?.constructor?.name,inferredLiveNoLogin:false}));assert.ok(error?.constructor?.name==='PrismaClientInitializationError'||['P1000','P1010'].includes(safeCode),'Unexpected synthetic connection refusal class');return 'UNKNOWN_AUTHENTICATION_REJECTED'}finally{await probe.$disconnect()}}
async function withEnv(env,run){const prior={...process.env};try{for(const k of Object.keys(process.env))delete process.env[k];Object.assign(process.env,plainSystem,env);return await run()}finally{for(const k of Object.keys(process.env))delete process.env[k];Object.assign(process.env,prior)}}
try {
 const [m]=await db.$queryRaw`SELECT count(*)::int AS n FROM public._prisma_migrations WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL`;assert.equal(m.n,55)
 psql('tests/fixtures/mcp-managed-creator.sql',[]);pass('managed-creator-shape-and-regrant-rollback')
 const crmPhysical=await physical(db)
 await db.$executeRawUnsafe('CREATE DATABASE hosting_private_qa')
 ledger=new PrismaClient({datasourceUrl:privateTarget.href,log:[]});const privatePhysical=await physical(ledger)
 assert.notEqual(crmPhysical.hash,privatePhysical.hash)
 const baseline=JSON.parse(readFileSync('tests/fixtures/crm-rls-baseline.json','utf8'))
 for(const table of baseline.tables){assert.match(table,/^[A-Za-z_][A-Za-z0-9_]*$/);await db.$executeRawUnsafe(`ALTER TABLE public."${table}" ENABLE ROW LEVEL SECURITY`)}
 const orgA=await db.organization.create({data:{name:'Artificial named pilot',slug:'crm-profile-a-'+randomUUID()}})
 const orgB=await db.organization.create({data:{name:'Artificial other tenant',slug:'crm-profile-b-'+randomUUID()}})
 const demo=await db.organization.create({data:{name:'Artificial demo',slug:'crm-profile-demo-'+randomUUID()}})
 const password=randomBytes(20).toString('hex'),passHash=await bcrypt.hash(password,4)
 const [admin,foreign,demoActor]=await Promise.all([
  db.user.create({data:{email:'named-'+randomUUID()+'@example.invalid',name:'Artificial named administrator',password:passHash,role:'admin',organizationId:orgA.id}}),
  db.user.create({data:{email:'foreign-'+randomUUID()+'@example.invalid',name:'Artificial unrelated administrator',password:passHash,role:'admin',organizationId:orgB.id}}),
  db.user.create({data:{email:'demo-'+randomUUID()+'@example.invalid',name:'Artificial demo visitor',password:passHash,role:'employee',organizationId:demo.id}}),
 ])
 const {exerciseOffline}=await import('./mcp-offline-postgres.mjs')
 await exerciseOffline(db,target,PrismaClient,{operator:'synthetic',target:crmPhysical.hash,nonce:randomBytes(32).toString('hex'),
  demoHash:sha(demo.id+':'+demoActor.id),selector:{organizationName:orgA.name,email:admin.email}},
  {organizationId:orgA.id,principalId:admin.id},pass)
 for(const [kind,name] of Object.entries(roles))await db.$executeRawUnsafe(`CREATE ROLE "${name}" ${['auth','reader','publisher'].includes(kind)?'NOLOGIN':'LOGIN'} CONNECTION LIMIT ${kind==='private'?2:1} PASSWORD '${passwords[kind]}' NOINHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS`)
 const vars=['expected_database=analytics_qa','expected_crm_target_sha256='+crmPhysical.hash,'auth_role='+roles.auth,'reader_role='+roles.reader,'auth_connection_limit=1','reader_connection_limit=1','pilot_organization_id='+orgA.id,'pilot_actor_id='+admin.id]
 await db.$executeRawUnsafe(`GRANT USAGE ON SCHEMA public TO "${roles.auth}"`)
 const preexistingMetadata=await snapshot();psql('scripts/security/mcp-crm-pilot-setup.sql',vars,false);assert.equal(await snapshot(),preexistingMetadata)
 await db.$executeRawUnsafe(`REVOKE USAGE ON SCHEMA public FROM "${roles.auth}"`);pass('preexisting-metadata-grants-refused-and-preserved')
 await db.$executeRawUnsafe('ALTER TABLE public."User" DISABLE ROW LEVEL SECURITY')
 let unsafe=await snapshot();psql('scripts/security/mcp-crm-pilot-setup.sql',vars,false);assert.equal(await snapshot(),unsafe)
 await db.$executeRawUnsafe('ALTER TABLE public."User" ENABLE ROW LEVEL SECURITY')
 await db.$executeRawUnsafe('CREATE POLICY synthetic_setup_or ON public."User" FOR SELECT TO PUBLIC USING(true)')
 unsafe=await snapshot();psql('scripts/security/mcp-crm-pilot-setup.sql',vars,false);assert.equal(await snapshot(),unsafe)
 await db.$executeRawUnsafe('DROP POLICY synthetic_setup_or ON public."User"')
 await db.$executeRawUnsafe('GRANT SELECT (password) ON public."User" TO PUBLIC')
 unsafe=await snapshot();psql('scripts/security/mcp-crm-pilot-setup.sql',vars,false);assert.equal(await snapshot(),unsafe)
 await db.$executeRawUnsafe('REVOKE SELECT (password) ON public."User" FROM PUBLIC')
 await db.$executeRawUnsafe(`CREATE FUNCTION public.synthetic_setup_definer() RETURNS integer LANGUAGE sql SECURITY DEFINER AS 'SELECT 1'`)
 unsafe=await snapshot();psql('scripts/security/mcp-crm-pilot-setup.sql',vars,false);assert.equal(await snapshot(),unsafe)
 await db.$executeRawUnsafe('DROP FUNCTION public.synthetic_setup_definer()')
 pass('setup-refuses-disabled-rls-public-policy-public-grant-and-callable-definer')
 const before=await snapshot()
 const setup='scripts/security/mcp-crm-pilot-setup.sql',rollback='scripts/security/mcp-crm-pilot-rollback.sql'
 const source=readFileSync(setup,'utf8');const fault=join(root,'late-setup-error.sql')
 assert.match(source,/COMMIT;\s*$/);writeFileSync(fault,source.replace(/COMMIT;\s*$/,'SELECT 1/0;\nCOMMIT;\n'),{flag:'wx'})
 psql(fault,vars,false);assert.equal(await snapshot(),before);pass('setup-late-db-error-atomic')
 async function rejectDelegation(role,file){
  const before=await snapshot()
  await db.$executeRawUnsafe('CREATE ROLE fixture_delegate CREATEROLE NOLOGIN NOINHERIT')
  await db.$executeRawUnsafe(`GRANT "${role}" TO fixture_delegate WITH ADMIN TRUE, INHERIT FALSE, SET FALSE`)
  try {
   psql(file,vars,false)
   assert.equal(await snapshot(),before)
  } finally {
   await db.$executeRawUnsafe('DROP ROLE fixture_delegate')
  }
  pass('reject-delegation-'+file.split('/').pop())
 }
 await rejectDelegation(roles.auth,setup)
 psql(setup,vars);assert.equal(await columnCount(roles.auth),16);assert.equal(await columnCount(roles.reader),31)
 assert.equal(await roleLogin(roles.auth),false);assert.equal(await roleLogin(roles.reader),false);pass('setup-exact16-31-staged-nologin')
 const staged=await snapshot();psql(setup,vars,false);assert.equal(await snapshot(),staged);pass('preexisting-rights-refused-without-mutation')
 psql('scripts/security/mcp-private-store.sql',['runtime_role='+roles.private,'publisher_role='+roles.publisher],true,privateTarget)
 const urls={};for(const kind of Object.keys(roles)){const u=new URL(kind==='private'||kind==='publisher'?privateTarget:target);u.username=roles[kind];u.password=passwords[kind];u.searchParams.set('connection_limit',kind==='private'?'2':'1');urls[kind]=u.href}
 assert.equal(await loginAttempt(urls.auth),'UNKNOWN_AUTHENTICATION_REJECTED');assert.equal(await loginAttempt(urls.reader),'UNKNOWN_AUTHENTICATION_REJECTED');pass('actual-staged-role-state-distinct-from-authentication-result')
 await db.$transaction(async tx=>{await tx.$executeRawUnsafe(`ALTER ROLE "${roles.auth}" LOGIN`);await tx.$executeRawUnsafe(`ALTER ROLE "${roles.reader}" LOGIN`)})
 const sameTenantDemo=await db.user.create({data:{email:'same-demo-'+randomUUID()+'@example.invalid',name:'Artificial same-tenant demo',password:passHash,role:'employee',organizationId:orgA.id}})
 for(const organization of [orgA,orgB]){
  const client=await db.client.create({data:{firstName:'Artificial',lastName:'Client',organizationId:organization.id}})
  const service=await db.service.create({data:{name:'Artificial service',organizationId:organization.id}})
  await db.case.create({data:{clientId:client.id,serviceId:service.id,organizationId:organization.id}})
  await db.task.create({data:{title:'Artificial task',organizationId:organization.id}})
  await db.lead.createMany({data:Array.from({length:5},()=>({organizationId:organization.id,source:'manual'}))})
 }
 const caSha=sha(readFileSync(join(root,'ca.crt'))),secret=()=>randomBytes(48).toString('base64url'),jwk=generateKeyPairSync('rsa',{modulusLength:2048}).privateKey.export({format:'jwk'})
 const at=new Date(),expiry=new Date(at.getTime()+15*60*1000),projectId='prj_syntheticCrmProfiles0001',deploymentId='dpl_syntheticCrmProfiles0001'
 const profile={version:2,issuer:'https://127.0.0.1:3244/api/legalhub',projectId,deploymentId,environment:'preview',sharedDemoBindingSha256:sha(demo.id+':'+demoActor.id),ingress:{kind:'vercel',projectId,deploymentId,environment:'preview'},
  crm:{targetHash:crmPhysical.hash,routeHash:hostedRouteHash(urls.auth),authRole:roles.auth,readerRole:roles.reader,authCaSha256:caSha,readerCaSha256:caSha},private:{targetHash:privatePhysical.hash,routeHash:hostedRouteHash(urls.private),role:roles.private,caSha256:caSha},publisher:{role:roles.publisher},
  pilots:[{organization:orgA.id,consentActorId:admin.id,consentReference:'synthetic-explicit-named-admin',releaseHash:'a'.repeat(64)}],
  clients:['https://chatgpt.com/connector_platform_oauth_redirect','https://claude.ai/api/mcp/auth_callback'].map((uri,i)=>({client_id:'synthetic-crm-client-'+i,redirect_uris:[uri],response_types:['code'],grant_types:['authorization_code','refresh_token'],token_endpoint_auth_method:'none'})),
  capacity:{status:'verified',mechanism:'hard-instance-admission-v1',admissionScope:'credential-set-all-revisions',instanceUnit:'node-runtime-isolate',reference:'synthetic-owned-one-isolate',verifiedAt:at.toISOString(),expiresAt:expiry.toISOString(),projectId,deploymentId,hardMaxInstances:1,authPool:1,readerPool:1,privatePool:2,publisherPool:1,publisherInstances:0,crmAllocation:2,privateAllocation:2,crmServerMaxConnections:crmPhysical.maximum,privateServerMaxConnections:privatePhysical.maximum,authRoleLimit:1,readerRoleLimit:1,privateRoleLimit:2,publisherRoleLimit:1,crmClusterHash:hostedClusterHash(crmPhysical.cluster),privateClusterHash:hostedClusterHash(privatePhysical.cluster),crmTargetHash:crmPhysical.hash,privateTargetHash:privatePhysical.hash,crmRouteHash:hostedRouteHash(urls.auth),privateRouteHash:hostedRouteHash(urls.private),crmReservedConnections:crmPhysical.reserved,privateReservedConnections:privatePhysical.reserved,crmHeadroom:2,privateHeadroom:2}}
 const serialized=JSON.stringify(profile)
 const env={DATABASE_URL:'postgresql://synthetic@127.0.0.1:1/never_connect',NODE_ENV:'production',NEXT_TELEMETRY_DISABLED:'1',MCP_ENABLED:'false',MCP_HOSTED_PROFILE_MODE:'dedicated-readonly-v1',MCP_HOSTING_MODE:'hosted-profile-v2',MCP_DATA_MODE:'synthetic',MCP_HOSTED_TEST_ROOT:root,MCP_HOSTED_TEST_TRANSPORT_SECRET:secret(),MCP_HOSTED_SESSION_SECRET:secret(),MCP_HOSTED_INGRESS_KEY:secret(),MCP_HOSTED_PROFILE:serialized,MCP_HOSTED_PROFILE_SHA256:sha(serialized),MCP_HOSTED_AUTH_DATABASE_URL:urls.auth,MCP_ANALYTICS_DATABASE_URL:urls.reader,MCP_PRIVATE_DATABASE_URL:urls.private,MCP_COOKIE_KEYS:JSON.stringify([secret()]),MCP_JWKS:JSON.stringify({keys:[{...jwk,alg:'RS256',kid:'synthetic-crm'}]}),MCP_PRIVATE_KEY:randomBytes(32).toString('base64'),SHARED_DEMO_BINDING:demo.id+':'+demoActor.id}
 await withEnv(env,async()=>{
  const config=hostedProfileConfig();assert.ok(config?.testTransport)
  const descriptors=crmProfilesFromHostedConfig(config),prepared=prepareCrmPilotProfiles(descriptors,config.profile.private.targetHash);assert.equal(prepared.status,'READY')
  let allocations=0;assert.equal(createCrmPilotClients([{purpose:'web-auth',status:'missing'},{purpose:'analytics-reader',status:'missing'}],config.profile.private.targetHash,()=>{allocations++;throw Error('UNEXPECTED_ALLOCATION')}).status,'UNKNOWN');assert.equal(allocations,0)
  clients=hostedProcessClients(config);assert.equal(hostedProcessClients(config),clients)
  authProbe=clients.auth;readerProbe=guardedHostedClient(clients.reader,'reader',config);privateProbe=guardedHostedClient(clients.private,'private',config)
  // Deliberately omit every application WHERE predicate: PostgreSQL itself filters.
  const authRows=await authProbe.$queryRaw`SELECT id,password,"organizationId" FROM public."User"`
  assert.deepEqual(authRows.map(r=>r.id),[admin.id]);assert.equal(authRows[0].password,passHash)
  assert.ok(!authRows.some(r=>[foreign.id,demoActor.id,sameTenantDemo.id].includes(r.id)))
  assert.deepEqual((await authProbe.$queryRaw`SELECT id FROM public."Organization"`).map(r=>r.id),[orgA.id])
  for(const table of ['User','Lead','Client','Case','Service','Task']){
   const rows=await clients.reader.$queryRawUnsafe(`SELECT id,"organizationId" FROM public."${table}"`)
   assert.ok(rows.length>0&&rows.every(r=>r.organizationId===orgA.id))
  }
  assert.deepEqual((await clients.reader.$queryRaw`SELECT id FROM public."Organization"`).map(r=>r.id),[orgA.id])
  pass('bare-restricted-sessions-enforce-auth-principal-and-tenant-on-every-table')
  await authProbe.$transaction(async tx=>{
   await tx.$executeRaw`SELECT set_config('legalhub.pilot.organization',${orgB.id},true)`
   await tx.$executeRaw`SELECT set_config('legalhub.pilot.actor',${String(foreign.id)},true)`
   assert.deepEqual((await tx.$queryRaw`SELECT id FROM public."User"`).map(r=>r.id),[admin.id])
  })
  await assert.rejects(authProbe.$transaction(async tx=>{await tx.$executeRawUnsafe('SET LOCAL row_security=off');await tx.$queryRaw`SELECT id FROM public."User"`}),e=>e?.code==='P2010')
  await assert.rejects(authProbe.$executeRawUnsafe(`SET ROLE "${roles.reader}"`),e=>e?.code==='P2010')
  pass('mutable-tenant-settings-row-security-off-and-set-role-cannot-bypass-scope')
  // A concurrent owner-created broad OR policy cannot defeat the restrictive DB
  // fence, and serving refuses the unqualified combined policy set.
  await db.$executeRawUnsafe(`CREATE POLICY synthetic_extra_public ON public."User" FOR SELECT TO PUBLIC USING(true)`)
  assert.deepEqual((await authProbe.$queryRaw`SELECT id FROM public."User"`).map(r=>r.id),[admin.id])
  await assert.rejects(hostedProfileAuthRead(authProbe,async()=>undefined),/MCP_HOSTED_SESSION_ATTESTATION_REFUSED/)
  await db.$executeRawUnsafe('DROP POLICY synthetic_extra_public ON public."User"')
  await db.$executeRawUnsafe('ALTER TABLE public."User" DISABLE ROW LEVEL SECURITY')
  await assert.rejects(hostedProfileAuthRead(authProbe,async()=>undefined),/MCP_HOSTED_SESSION_ATTESTATION_REFUSED/)
  await db.$executeRawUnsafe('ALTER TABLE public."User" ENABLE ROW LEVEL SECURITY')
  await db.$executeRawUnsafe(`CREATE FUNCTION public.synthetic_definer_escape() RETURNS integer LANGUAGE sql SECURITY DEFINER AS 'SELECT 1'`)
  await assert.rejects(hostedProfileAuthRead(authProbe,async()=>undefined),/MCP_HOSTED_SESSION_ATTESTATION_REFUSED/)
  await db.$executeRawUnsafe('DROP FUNCTION public.synthetic_definer_escape()')
  pass('serving-refuses-public-or-policy-disabled-rls-and-callable-definer-drift')
  await db.$executeRawUnsafe(`CREATE FUNCTION public.synthetic_owned_invoker() RETURNS integer LANGUAGE sql SECURITY INVOKER AS 'SELECT 1'`)
  await db.$executeRawUnsafe(`ALTER FUNCTION public.synthetic_owned_invoker() OWNER TO "${roles.auth}"`)
  // The role could alter its own invoker function later; runtime must fail now,
  // rather than waiting until its SECURITY property or body changes.
  await assert.rejects(hostedProfileAuthRead(authProbe,async()=>undefined),/MCP_HOSTED_SESSION_ATTESTATION_REFUSED/)
  await db.$executeRawUnsafe('DROP FUNCTION public.synthetic_owned_invoker()')
  pass('serving-refuses-owned-invoker-function-drift')

  const result=await hostedProfileAuthRead(authProbe,tx=>tx.user.findFirst({where:{id:admin.id,organizationId:orgA.id,email:admin.email},select:{id:true,organizationId:true,role:true,restrictedAccess:true,password:true}}));assert.equal(result?.id,admin.id);assert.equal(result?.password,passHash)
  await readerProbe.$transaction(async tx=>{const [r]=await tx.$queryRaw`SELECT current_user::text AS role,current_database()::text AS database`;assert.equal(r.role,roles.reader);assert.equal(r.database,'analytics_qa')})
  let releaseCalls=0;const releases=new Proxy({},{get(){releaseCalls++;throw Error('UNEXPECTED_RELEASE_OPERATION')}})
  const analytics=createAnalyticsService(readerProbe,releases),principal={id:admin.id,organizationId:orgA.id,sessionVersion:0}
  assert.ok((await analytics.catalog(principal)).length>0);await assert.rejects(analytics.catalog({...principal,sessionVersion:1}),e=>e?.code==='FORBIDDEN');assert.equal(releaseCalls,0)
  await privateProbe.$transaction(tx=>assertHostedProfileSession(tx,'private',config))
  pass('actual-serving-factory-and-same-crm-distinct-private-session-attestation')
  assert.equal(await hostedProfileAuthRead(authProbe,tx=>tx.user.findFirst({where:{id:foreign.id,organizationId:orgB.id},select:{id:true,organizationId:true,role:true,restrictedAccess:true}})),null)
  await db.user.update({where:{id:demoActor.id},data:{role:'admin'}})
  assert.equal(await hostedProfileAuthRead(authProbe,tx=>tx.user.findFirst({where:{id:demoActor.id,organizationId:demo.id},select:{id:true,organizationId:true,role:true,restrictedAccess:true}})),null)
  await db.user.update({where:{id:demoActor.id},data:{role:'employee'}})
  pass('foreign-admin-and-demo-mcp-denied')
  for(const [change,restore] of [[{role:'employee'},{role:'admin'}],[{restrictedAccess:true},{restrictedAccess:false}]]){
   await db.user.update({where:{id:admin.id},data:change});await assert.rejects(hostedProfileAuthRead(authProbe,async()=>undefined),/MCP_NAMED_PILOT_REFUSED/);await db.user.update({where:{id:admin.id},data:restore})
  }
  await db.organization.update({where:{id:orgA.id},data:{status:'suspended'}});await assert.rejects(hostedProfileAuthRead(authProbe,async()=>undefined),/MCP_NAMED_PILOT_REFUSED/);await db.organization.update({where:{id:orgA.id},data:{status:'active'}})
  pass('current-role-restriction-active-organization-rechecked')
  await db.user.update({where:{id:admin.id},data:{role:'owner'}});await hostedProfileAuthRead(authProbe,async()=>undefined);await db.user.update({where:{id:admin.id},data:{role:'admin'}});pass('existing-owner-admin-capability-contract-preserved')
  await assert.rejects(authProbe.$queryRaw`SELECT "createdAt" FROM public."User"`,e=>e?.code==='P2010');await assert.rejects(clients.reader.$queryRaw`SELECT password FROM public."User"`,e=>e?.code==='P2010')
  await assert.rejects(clients.reader.$executeRaw`UPDATE public."User" SET role='admin'`,e=>e?.code==='P2010');await assert.rejects(clients.reader.$queryRaw`SELECT nextval('public."User_id_seq"')`,e=>e?.code==='P2010')
  await assert.rejects(authProbe.$executeRaw`UPDATE public."User" SET role='admin'`,e=>e?.code==='P2010')
  await assert.rejects(authProbe.$queryRaw`SELECT nextval('public."User_id_seq"')`,e=>e?.code==='P2010')
  await assert.rejects(authProbe.$executeRawUnsafe('ALTER POLICY legalhub_crm_pilot_auth_fence_v2 ON public."User" USING(true)'),e=>e?.code==='P2010')
  pass('extra-auth-column-reader-password-writes-and-sequences-denied')
  const [counts]=await db.$queryRaw`SELECT (SELECT count(*)::int FROM pg_stat_activity WHERE usename=${roles.auth}) AS auth,(SELECT count(*)::int FROM pg_stat_activity WHERE usename=${roles.reader}) AS reader,(SELECT count(*)::int FROM pg_stat_activity WHERE usename=${roles.private}) AS private`;assert.ok(counts.auth<=1&&counts.reader<=1&&counts.private<=2);pass('single-registry-client-pool-envelope')
 })
 await Promise.all([clients.auth.$disconnect(),clients.reader.$disconnect(),clients.private.$disconnect()]);clients=null
 // Existing historical PUBLIC role-only baseline is upgraded in place with
 // no regrant. It remains immutable and only its exact combination is accepted.
 const readerTables=['Organization','User','Lead','Client','Case','Service','Task']
 await db.$executeRawUnsafe(`ALTER ROLE "${roles.reader}" NOLOGIN`)
 for(const table of readerTables){
  for(const mode of ['allow','fence'])await db.$executeRawUnsafe(`DROP POLICY legalhub_crm_pilot_reader_${mode}_v2 ON public."${table}"`)
  await db.$executeRawUnsafe(`CREATE POLICY legalhub_reader_v1 ON public."${table}" FOR SELECT TO PUBLIC USING(CURRENT_USER='${roles.reader}')`)
 }
 const upgrade='scripts/security/mcp-crm-pilot-reader-scope-upgrade.sql',stop='scripts/security/mcp-crm-pilot-reader-scope-stop.sql'
 await db.$executeRawUnsafe('ALTER POLICY legalhub_reader_v1 ON public."User" USING(true)')
 let baselineDrift=await snapshot();psql(upgrade,vars,false);assert.equal(await snapshot(),baselineDrift)
 await db.$executeRawUnsafe(`ALTER POLICY legalhub_reader_v1 ON public."User" USING(CURRENT_USER='${roles.reader}')`)
 const readerBaseline=await snapshot(),upgradeFault=join(root,'late-upgrade-error.sql')
 writeFileSync(upgradeFault,readFileSync(upgrade,'utf8').replace(/COMMIT;\s*$/,'SELECT 1/0;\nCOMMIT;\n'),{flag:'wx'})
 psql(upgradeFault,vars,false);assert.equal(await snapshot(),readerBaseline)
 await rejectDelegation(roles.reader,upgrade)
 psql(upgrade,vars);assert.equal(await columnCount(roles.reader),31);assert.equal(await roleLogin(roles.reader),false)
 const [legacyCount]=await db.$queryRaw`SELECT count(*)::int AS n FROM pg_policies WHERE schemaname='public' AND policyname='legalhub_reader_v1'`;assert.equal(legacyCount.n,7)
 await db.$executeRawUnsafe(`ALTER ROLE "${roles.reader}" LOGIN`)
 const upgraded=new PrismaClient({datasourceUrl:urls.reader,log:[]})
 try{
  assert.ok((await upgraded.$queryRaw`SELECT id,"organizationId" FROM public."Lead"`).every(r=>r.organizationId===orgA.id))
  await withEnv(env,async()=>{const cfg=hostedProfileConfig();await guardedHostedClient(upgraded,'reader',cfg).$queryRaw`SELECT id FROM public."Lead"`})
 }finally{await upgraded.$disconnect()}
 await rejectDelegation(roles.reader,stop)
 psql(stop,vars);assert.equal(await columnCount(roles.reader),31);assert.equal(await roleLogin(roles.reader),false)
 const [fences]=await db.$queryRaw`SELECT count(*)::int AS n FROM pg_policies WHERE schemaname='public' AND policyname='legalhub_crm_pilot_reader_fence_v2'`;assert.equal(fences.n,7)
 // The fixture owns this artificial baseline; remove it only to resume testing
 // the separate fresh-pair rollback. The live upgrade's rollback retains it.
 for(const table of readerTables)await db.$executeRawUnsafe(`DROP POLICY legalhub_reader_v1 ON public."${table}"`)
 pass('existing-public-reader-policy-only-upgrade-atomic-serving-and-safe-stop')
 await db.$executeRawUnsafe(`GRANT UPDATE (role) ON public."User" TO "${roles.auth}"`)
 const writeDrift=await snapshot();psql('scripts/security/mcp-crm-pilot-auth-rollback.sql',vars,false);assert.equal(await snapshot(),writeDrift)
 await db.$executeRawUnsafe(`REVOKE UPDATE (role) ON public."User" FROM "${roles.auth}"`)
 pass('matching-rollback-refuses-effective-write-rights-drift')
 const rowsBefore=await db.user.count(),dataBeforeRollback=await businessSnapshot()
 await rejectDelegation(roles.auth,'scripts/security/mcp-crm-pilot-auth-rollback.sql')
 psql('scripts/security/mcp-crm-pilot-auth-rollback.sql',vars);assert.equal(await columnCount(roles.auth),0);assert.equal(await columnCount(roles.reader),31)
 const readerStable=await db.$queryRaw`SELECT attrelid::text,attnum FROM pg_attribute a JOIN pg_class c ON c.oid=a.attrelid WHERE c.relnamespace='public'::regnamespace AND a.attnum>0 AND NOT a.attisdropped AND has_column_privilege(${roles.reader},c.oid,a.attnum,'SELECT') ORDER BY attrelid,attnum`
 await rejectDelegation(roles.auth,'scripts/security/mcp-crm-pilot-auth-setup.sql')
 psql('scripts/security/mcp-crm-pilot-auth-setup.sql',vars);assert.equal(await columnCount(roles.auth),16);assert.equal(await columnCount(roles.reader),31)
 assert.deepEqual(await db.$queryRaw`SELECT attrelid::text,attnum FROM pg_attribute a JOIN pg_class c ON c.oid=a.attrelid WHERE c.relnamespace='public'::regnamespace AND a.attnum>0 AND NOT a.attisdropped AND has_column_privilege(${roles.reader},c.oid,a.attnum,'SELECT') ORDER BY attrelid,attnum`,readerStable);pass('auth-only-setup-rollback-preserves-existing-reader')
 const full=await snapshot(),rollbackFault=join(root,'late-rollback-error.sql');writeFileSync(rollbackFault,readFileSync(rollback,'utf8').replace(/COMMIT;\s*$/,'SELECT 1/0;\nCOMMIT;\n'),{flag:'wx'});psql(rollbackFault,vars,false);assert.equal(await snapshot(),full);pass('rollback-late-db-error-atomic')
 await rejectDelegation(roles.reader,rollback)
 psql(rollback,vars);assert.equal(await columnCount(roles.auth),0);assert.equal(await columnCount(roles.reader),0);assert.equal(await roleLogin(roles.auth),false);assert.equal(await roleLogin(roles.reader),false);assert.equal(await db.user.count(),rowsBefore);assert.equal(await businessSnapshot(),dataBeforeRollback);pass('rollback-restores-inactive-rights-without-data-history-change')
 if(process.env.MCP_PILOT_FLOW_TEST==='1'){
  const {pilotFlow}=await import('./pilot-authority-flow.mjs')
  const runtime=new PrismaClient({datasourceUrl:urls.private,log:[]})
  try{await withEnv({DATABASE_URL:'postgresql://synthetic@127.0.0.1:1/never_connect'},()=>pilotFlow(db,ledger,runtime,admin,foreign,password,pass))}finally{await runtime.$disconnect()}
 }
 console.log(JSON.stringify({event:'CRM_PROFILE_INTEGRATION_PASS',checks:checks.length,schemaMigrations:55,authColumns:16,readerColumns:31,authReaderSamePhysicalCrm:true,privateDistinct:true,servingRawAuthClients:1,servingRawReaderClients:1,oldOrdinaryAuthFilesChanged:false,actualVendorCalls:0,liveTargets:0,profileConnectionMeaning:'synthetic-existing-profile-only-not-live-NOLOGIN-proof'}))
} finally {
 await Promise.allSettled([clients?.auth,clients?.reader,clients?.private,ledger,db].filter(Boolean).map(c=>c.$disconnect()))
}
