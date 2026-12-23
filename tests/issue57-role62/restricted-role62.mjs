// Focused Issue57 role compatibility: actual released#62 handlers + owned local DB.
// This is not a Production role grant, authentication/TLS/Preview or provider trial.
import assert from 'node:assert/strict'
import {createRequire} from 'node:module'
import {readFileSync,writeFileSync} from 'node:fs'
import {resolve,dirname,posix} from 'node:path'
import {fileURLToPath} from 'node:url'
import {spawnSync} from 'node:child_process'
import {randomUUID} from 'node:crypto'

const here=dirname(fileURLToPath(import.meta.url)),source=resolve(here,'../..')
const revision='672f3cb2301c27ab1a4963cf912dd6378a14a4a0'
assert.equal(process.env.ISSUE57_ROLE_QA,'owned-local-synthetic-only')
process.env.NOTIFICATIONS_ENABLED='true';process.env.NOTIFICATION_EVENTS_ENABLED='true'
const target=new URL(process.env.ISSUE57_ROLE_QA_URL||'about:blank')
assert.equal(target.protocol,'postgresql:');assert.equal(target.hostname,'127.0.0.1')
assert.ok(target.port&&target.port!=='5432');assert.equal(target.pathname,'/c1_role_qa');assert.equal(target.search+target.hash,'')
const depRoot=resolve(process.env.ISSUE57_ROLE_QA_DEPENDENCY_ROOT||source)
assert.equal(spawnSync('git',['-C',source,'diff','--exit-code',revision,'--','src','prisma','certs','package.json','package-lock.json','next.config.js'],{encoding:'utf8'}).status,0,'released application inputs must match')
for(const name of ['package.json','package-lock.json','prisma/schema.prisma'])assert.equal(readFileSync(resolve(depRoot,name),'utf8').replaceAll('\r\n','\n'),readFileSync(resolve(source,name),'utf8').replaceAll('\r\n','\n'))
const require=createRequire(resolve(depRoot,'package.json'))
const {PrismaClient,Prisma}=require('@prisma/client'),{NextRequest}=require('next/server'),ts=require('typescript')
assert.equal(Prisma.prismaVersion.client,'5.22.0')
const profile=JSON.parse(readFileSync(resolve(here,'fixtures/runtime-role-profile.json'),'utf8'))
const baseline=JSON.parse(readFileSync(resolve(here,'fixtures/crm-rls-baseline.json'),'utf8'))
const roles={web:'c1_role_web_'+randomUUID().replaceAll('-',''),worker:'c1_role_worker_'+randomUUID().replaceAll('-','')}
const db=new PrismaClient({datasourceUrl:target.href,log:[]}),apps=[]
const checks=[],knownBlockers=[],errors=[]
const report={event:'ISSUE57_ROLE62_LOCAL_RESULTS',version:1,source:revision,status:'RUNNING',driverVersion:Prisma.prismaVersion.client,actualApplicationHandlers:true,authContextStubbed:true,loopbackTrustFixture:true,providerCalls:0,productionConnections:0,productionChanges:0,checks,knownBlockers}
const oldError=console.error;console.error=(...args)=>{errors.push(typeof args.find(x=>x?.code)?.code==='string'?args.find(x=>x?.code).code:'SAFE_HANDLER_ERROR')}
const denied=error=>error?.meta?.code==='42501'||['P2004','P2010','P2011'].includes(error?.code)
async function check(name,run){report.currentCheck=name;await run();checks.push({name,status:'PASS'});delete report.currentCheck}
function actorClient(client,actor,effect=()=>{}){
 const cache=new Map()
 function load(path){
  const key=posix.normalize(path).replace(/\.ts$/,'')
  if(key==='src/lib/prisma')return {prisma:client}
  if(key==='src/lib/auth')return {getUser:async()=>actor,getOrganizationId:u=>u.organizationId}
  if(key==='src/lib/assignmentDelivery')return {dispatchAssignmentPush:async()=>{}}
  if(key==='src/lib/cloudinary')return {deleteCloudinaryDocumentResources:async rows=>{if(rows.length)effect();return rows.length},deleteCloudinaryResource:async()=>{effect();return true}}
  if(key==='src/lib/dropbox')return {getDropboxSettings:()=>({accessToken:''}),deleteDropboxFile:async()=>{effect();return true}}
  if(cache.has(key))return cache.get(key)
  const exports={};cache.set(key,exports)
  const {outputText}=ts.transpileModule(readFileSync(resolve(source,key+'.ts'),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,esModuleInterop:true}})
  new Function('require','exports',outputText)(id=>id.startsWith('@/')?load('src/'+id.slice(2)):id.startsWith('.')?load(posix.join(dirname(key).replaceAll('\\','/'),id)):require(id),exports)
  return exports
 }
 const send=async(path,{method='GET',body,params,headers={}}={})=>{
  const req=new NextRequest('http://127.0.0.1/api/'+path,{method,headers:{'Content-Type':'application/json',...headers},...(body===undefined?{}:{body:JSON.stringify(body)})})
  const res=await load('src/app/api/'+path.split('?')[0]+'/route')[method](req,{params:Promise.resolve(params)})
  return {status:res.status,body:await res.json()}
 }
 send.module=load;return send
}
async function fixture(org,{file=false,archive=true}={}){
 const client=await db.client.create({data:{organizationId:org,firstName:'SYNTHETIC',lastName:'Role62'}})
 const item=await db.case.create({data:{organizationId:org,clientId:client.id,status:archive?'Архив':'В работе'}})
 await db.payment.create({data:{caseId:item.id,amount:1}})
 const comment=await db.comment.create({data:{caseId:item.id,text:'SYNTHETIC',author:'SYNTHETIC'}})
 await db.statusHistory.create({data:{caseId:item.id,toStatus:'SYNTHETIC',changedBy:'SYNTHETIC'}})
 await db.commentRevision.create({data:{commentId:comment.id,previousText:'SYNTHETIC',version:1,editorId:1,editorName:'SYNTHETIC'}})
 if(file)await db.caseDocument.create({data:{caseId:item.id,name:'SYNTHETIC',publicId:'synthetic-local-no-provider-'+randomUUID(),storageProvider:'cloudinary'}})
 return {client,item,comment}
}
const snapshot=x=>Promise.all([db.client.count({where:{id:x.client.id}}),db.case.count({where:{id:x.item.id}}),db.payment.count({where:{caseId:x.item.id}}),db.comment.count({where:{caseId:x.item.id}}),db.statusHistory.count({where:{caseId:x.item.id}}),db.commentRevision.count({where:{commentId:x.comment.id}})])
try{
 const tables=(await db.$queryRaw`SELECT tablename FROM pg_tables WHERE schemaname='public' AND tablename<>'_prisma_migrations'`).map(x=>x.tablename)
 assert.deepEqual(tables.sort(),[...profile.crud,...profile.directSelectInsertOnly].sort())
 assert.equal(tables.length,52);report.applicationTables=52;report.directAppendOnlyTables=3
 for(const name of Object.values(roles))await db.$executeRawUnsafe(`CREATE ROLE "${name}" LOGIN NOINHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS CONNECTION LIMIT 4`)
 await db.$executeRawUnsafe('REVOKE CREATE,TEMPORARY ON DATABASE c1_role_qa FROM PUBLIC');await db.$executeRawUnsafe('REVOKE CREATE ON SCHEMA public FROM PUBLIC')
 for(const name of Object.values(roles)){await db.$executeRawUnsafe(`GRANT CONNECT ON DATABASE c1_role_qa TO "${name}"`);await db.$executeRawUnsafe(`GRANT USAGE ON SCHEMA public TO "${name}"`)}
 for(const name of profile.crud)await db.$executeRawUnsafe(`GRANT SELECT,INSERT,UPDATE,DELETE ON public."${name}" TO "${roles.web}"`)
 for(const name of profile.directSelectInsertOnly)await db.$executeRawUnsafe(`GRANT SELECT,INSERT ON public."${name}" TO "${roles.web}"`)
 await db.$executeRawUnsafe(`GRANT USAGE ON ALL SEQUENCES IN SCHEMA public TO "${roles.web}"`)
 const appUrl=new URL(target);appUrl.username=roles.web;const app=new PrismaClient({datasourceUrl:appUrl.href,log:[{emit:'event',level:'query'}]});apps.push(app)
 const statusQueries=[]
 // Inspect synthetic CaseStatus query shape in memory only. Never print SQL/parameters.
 app.$on('query',event=>{if(event.query.includes('"CaseStatus"'))statusQueries.push({sql:event.query,params:event.params})})
 const workerUrl=new URL(target);workerUrl.username=roles.worker;const worker=new PrismaClient({datasourceUrl:workerUrl.href,log:[]});apps.push(worker)
 await check('actual runtime identity, no administrative flags/memberships/ownership',async()=>{
  const [m]=await app.$queryRaw`SELECT current_user AS role,session_user AS session,rolsuper,rolcreatedb,rolcreaterole,rolreplication,rolbypassrls,(SELECT count(*)::int FROM pg_auth_members WHERE member=r.oid) AS memberships,(SELECT count(*)::int FROM pg_class WHERE relowner=r.oid) AS owns FROM pg_roles r WHERE rolname=current_user`
  assert.equal(m.role,roles.web);assert.equal(m.session,roles.web);for(const n of ['rolsuper','rolcreatedb','rolcreaterole','rolreplication','rolbypassrls'])assert.equal(m[n],false);assert.equal(m.memberships,0);assert.equal(m.owns,0)
 })
 await check('bounded own-metadata proposal works with the restricted app client and no privilege expansion',async()=>{
  const row=await app.$transaction(async tx=>{
   await tx.$executeRawUnsafe('SET TRANSACTION READ ONLY')
   await tx.$executeRawUnsafe("SET LOCAL statement_timeout='3000ms'")
   await tx.$executeRawUnsafe("SET LOCAL lock_timeout='1000ms'")
   const rows=await tx.$queryRawUnsafe(`SELECT current_database() AS database,current_user AS role,session_user AS session,
    current_setting('transaction_read_only') AS read_only,current_setting('statement_timeout') AS statement_timeout,current_setting('lock_timeout') AS lock_timeout,
    (SELECT ssl FROM pg_catalog.pg_stat_ssl WHERE pid=pg_backend_pid()) AS backend_tls,
    r.rolsuper,r.rolcreatedb,r.rolcreaterole,r.rolreplication,r.rolbypassrls,r.rolcanlogin,
    (SELECT count(*)::int FROM pg_auth_members WHERE member=r.oid) AS memberships,
    (SELECT count(*)::int FROM pg_auth_members WHERE member=r.oid AND admin_option) AS admin_options,
    (SELECT count(*)::int FROM pg_class WHERE relowner=r.oid) AS owned_relations,
    (SELECT count(*)::int FROM pg_namespace WHERE nspowner=r.oid) AS owned_schemas,
    (SELECT count(*)::int FROM pg_proc WHERE proowner=r.oid) AS owned_functions,
    has_schema_privilege(current_user,'public','CREATE') AS schema_create,
    has_database_privilege(current_user,current_database(),'CREATE,TEMPORARY') AS db_create_temp
    FROM pg_catalog.pg_roles r WHERE rolname=current_user`)
   assert.equal(rows.length,1);return rows[0]
  },{maxWait:1000,timeout:6000})
  assert.equal(row.database,'c1_role_qa');assert.equal(row.role,roles.web);assert.equal(row.session,roles.web);assert.equal(row.read_only,'on')
  for(const key of ['rolsuper','rolcreatedb','rolcreaterole','rolreplication','rolbypassrls','schema_create','db_create_temp'])assert.equal(row[key],false)
  for(const key of ['memberships','admin_options','owned_relations','owned_schemas','owned_functions'])assert.equal(row[key],0)
  assert.equal(row.rolcanlogin,true);assert.equal(typeof row.backend_tls,'boolean')
  report.boundedOwnMetadata={readOnly:true,identityPrivatelyMatched:true,statementTimeout:'3s',lockTimeout:'1s',membershipCount:row.memberships,adminOptionCount:row.admin_options,ownedRelations:row.owned_relations,ownedSchemas:row.owned_schemas,ownedFunctions:row.owned_functions,administrativeFlagsAbsent:true,localObservedBackendTls:row.backend_tls,productionAttested:false}
 })
 await check('installed Runner cluster-control function capability is measured without granting access',async()=>{
  const [capability]=await app.$queryRaw`SELECT has_function_privilege(current_user,'pg_catalog.pg_control_system()','EXECUTE') AS allowed`
  if(capability.allowed){
   const [own]=await app.$queryRaw`SELECT system_identifier::text AS identity FROM pg_catalog.pg_control_system()`
   assert.match(own.identity,/^[0-9]+$/)
  }else await assert.rejects(app.$queryRaw`SELECT system_identifier::text FROM pg_catalog.pg_control_system()`,denied)
  report.runnerApplicationClusterProof={controlSystemExecuteAllowed:capability.allowed,accessGrantedToPass:false,installedRunnerOrProfileChanged:false,installedCompatibilityAttested:false}
 })
 for(const name of baseline.tables)await db.$executeRawUnsafe('ALTER TABLE public."'+name+'" ENABLE ROW LEVEL SECURITY')
 await check('historical enabled/no-policy baseline refuses restricted role',async()=>{await assert.rejects(app.organization.create({data:{name:'SYNTHETIC refused',slug:'refused-'+randomUUID()}}),/row-level security/i)})
 const policies=readFileSync(resolve(here,'fixtures/crm-runtime-rls-profile.sql'),'utf8').replaceAll(":'runtime_role'","'"+roles.web+"'").replace(/^\s*--.*$/gm,'')
 for(const statement of policies.split(';').map(s=>s.trim()).filter(Boolean))await db.$executeRawUnsafe(statement)
 report.reviewOnlyRlsPolicySimulated=true;report.historicalBaselineTables=baseline.tables.length;report.rowTenantIsolationSuppliedByRole=false
 const a=await app.organization.create({data:{name:'SYNTHETIC A',slug:'synthetic-a-'+randomUUID(),notificationAutomationEnabled:true,notificationAutomationActivatedAt:new Date(0)}})
 const b=await app.organization.create({data:{name:'SYNTHETIC B',slug:'synthetic-b-'+randomUUID()}})
 const user=await app.user.create({data:{organizationId:a.id,name:'SYNTHETIC',email:randomUUID()+'@example.invalid',password:'no-login',role:'owner'}})
 const other=await app.user.create({data:{organizationId:b.id,name:'SYNTHETIC',email:randomUUID()+'@example.invalid',password:'no-login',role:'owner'}})
 const asUser=actorClient(app,user)
 await check('normal core reads/tasks/notifications and sequence nextval under restricted role',async()=>{
  await app.employee.create({data:{organizationId:a.id,name:'SYNTHETIC',userId:user.id}})
  for(const path of ['leads','clients','cases','tasks','notifications'])assert.equal((await asUser(path)).status,200,path)
  const task=await asUser('tasks',{method:'POST',headers:{'X-LegalHub-Create-Request':randomUUID()},body:{title:'SYNTHETIC local role',assignedToId:user.id,dueDate:'2026-12-23'}});assert.equal(task.status,200)
  await app.notification.create({data:{organizationId:a.id,userId:user.id,type:'lead_assigned',title:'SYNTHETIC',body:'SYNTHETIC',entityType:'lead',entityId:'synthetic-no-record',deepLink:'/leads',dedupeKey:'synthetic-'+randomUUID()}})
  assert.equal((await asUser('notifications',{method:'PATCH',body:{all:true}})).status,200)
 })
 const statusA=await db.caseStatus.create({data:{organizationId:a.id,name:'В работе'}})
 const statusB=await db.caseStatus.create({data:{organizationId:b.id,name:'W toku'}})
 const c=await app.client.create({data:{organizationId:a.id,firstName:'SYNTHETIC',lastName:'Bulk'}})
 const item=await app.case.create({data:{organizationId:a.id,clientId:c.id,status:'W toku',assignedToId:user.id}})
 const foreignClient=await db.client.create({data:{organizationId:b.id,firstName:'SYNTHETIC',lastName:'Foreign'}})
 await db.case.create({data:{organizationId:b.id,clientId:foreignClient.id,status:'W toku',assignedToId:other.id}})
 const bulkBody=record=>({action:'unassign_employee',selection:{mode:'snapshot_v2',records:[{id:record.id,updatedAt:record.updatedAt.toISOString()}],filters:{search:'',activeFilter:statusA.name}},staffScope:'all'})
 await check('#62 filtered bulk resolves only organization CaseStatus and preserves tenant scope',async()=>{
  statusQueries.length=0
  const r=await asUser('cases/bulk',{method:'POST',body:bulkBody(item)});assert.equal(r.status,200);assert.equal(r.body.matched,1);assert.equal(r.body.updated,1)
  assert.ok(statusQueries.length>0)
  assert.ok(statusQueries.every(query=>query.sql.includes('"organizationId"')&&JSON.parse(query.params).includes(a.id)&&!JSON.parse(query.params).includes(b.id)))
  report.filteredBulkCaseStatusQueryScopePrivatelyVerified=true
  const foreign=await db.case.findFirst({where:{organizationId:b.id}});assert.equal((await asUser('cases/bulk',{method:'POST',body:bulkBody(foreign)})).status,409)
  assert.equal((await db.case.findUnique({where:{id:foreign.id}})).assignedToId,other.id)
 })
 await check('#62 new CaseStatus SELECT is required; absent grant refuses atomically without broadening profile',async()=>{
  const x=await db.case.create({data:{organizationId:a.id,clientId:c.id,status:'W toku',assignedToId:user.id}})
  await db.$executeRawUnsafe(`REVOKE SELECT ON public."CaseStatus" FROM "${roles.web}"`)
  try{const r=await asUser('cases/bulk',{method:'POST',body:bulkBody(x)});assert.equal(r.status,500);const after=await db.case.findUnique({where:{id:x.id}});assert.equal(after.assignedToId,user.id);assert.equal(+after.updatedAt,+x.updatedAt)}finally{await db.$executeRawUnsafe(`GRANT SELECT ON public."CaseStatus" TO "${roles.web}"`)}
 })
 await check('raw administration/history/migration access refused with reviewed grants unchanged',async()=>{
  for(const sql of ['CREATE TABLE public.forbidden_role62(id int)','CREATE SCHEMA forbidden_role62','ALTER TABLE public."Lead" ADD COLUMN forbidden_role62 int','TRUNCATE public."Lead"','SELECT * FROM public."_prisma_migrations"',`SET ROLE "${decodeURIComponent(target.username)}"`,'CREATE ROLE forbidden_role62','UPDATE public."LeadContactHistory" SET note=\'forbidden\'','DELETE FROM public."LeadContactHistory" WHERE false','DELETE FROM public."StatusHistory" WHERE false','DELETE FROM public."CommentRevision" WHERE false'])await assert.rejects(app.$executeRawUnsafe(sql),denied)
 })
 await check('API tenant/admin/archive refusals retain foreign and active Cases',async()=>{
  const x=await fixture(a.id,{archive:false}),foreign=await fixture(b.id)
  assert.equal((await asUser('cases/[id]',{method:'DELETE',params:{id:foreign.item.id}})).status,404)
  assert.equal((await asUser('clients/[id]',{method:'DELETE',params:{id:foreign.client.id}})).status,404)
  assert.equal((await asUser('cases/[id]',{method:'DELETE',params:{id:x.item.id}})).status,409)
  assert.equal((await actorClient(app,{...user,role:'employee'})('clients/[id]',{method:'DELETE',params:{id:x.client.id}})).status,403)
  assert.deepEqual(await snapshot(x),[1,1,1,1,1,1]);assert.deepEqual(await snapshot(foreign),[1,1,1,1,1,1])
 })
 await check('known released Client DELETE partial failure reproduced; history DELETE stays denied',async()=>{
  const x=await fixture(a.id),r=await asUser('clients/[id]',{method:'DELETE',params:{id:x.client.id}})
  assert.equal(r.status,500);assert.deepEqual(await snapshot(x),[1,1,0,0,1,0])
  knownBlockers.push({name:'Released Client DELETE is not atomic under append-only history profile',observed:'HTTP500; Payment/Comment/CommentRevision removed before forbidden StatusHistory DELETE; Client/Case/history retained',productionSwitchSafe:false})
 })
 await check('fileless archived Case delete uses existing history cascades without history DELETE grant',async()=>{
  const x=await fixture(a.id),r=await asUser('cases/[id]',{method:'DELETE',params:{id:x.item.id}})
  assert.equal(r.status,200);assert.deepEqual(await snapshot(x),[1,0,0,0,0,0])
 })
 await check('released Organization DELETE rolls DB back at history refusal after an external cleanup attempt',async()=>{
  const x=await fixture(b.id,{file:true});let organizationEffects=0
  const beforeDocuments=await db.caseDocument.count({where:{caseId:x.item.id}})
  const r=await actorClient(app,user,()=>organizationEffects++)('organizations/[id]',{method:'DELETE',params:{id:b.id}})
  assert.equal(r.status,500);assert.deepEqual(await snapshot(x),[1,1,1,1,1,1]);assert.equal(await db.organization.count({where:{id:b.id}}),1)
  assert.equal(beforeDocuments,1);assert.equal(await db.caseDocument.count({where:{caseId:x.item.id}}),1);assert.equal(organizationEffects,1)
  report.organizationDeleteBeforeCommitProviderStubCalls=organizationEffects
  knownBlockers.push({name:'Organization deletion requires direct history DELETE in released source',observed:'HTTP500 with complete DB rollback and CaseDocument retained, but external cleanup stub called once before the transaction; do not grant history DELETE',productionSwitchSafe:false})
 })
 await check('released Client/Case external cleanup happens before DB commit; simulated late failure exposes remaining file-order blocker',async()=>{
  const x=await fixture(a.id,{file:true});let effects=0
  await db.$executeRawUnsafe(`CREATE FUNCTION public.c1_role62_deny_case() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'SYNTHETIC late denial' USING ERRCODE='42501'; END $$`)
  await db.$executeRawUnsafe('CREATE TRIGGER c1_role62_deny_case BEFORE DELETE ON "Case" FOR EACH ROW EXECUTE FUNCTION public.c1_role62_deny_case()')
  try{await assert.rejects(actorClient(app,user,()=>effects++)('cases/[id]',{method:'DELETE',params:{id:x.item.id}}));assert.deepEqual(await snapshot(x),[1,1,1,1,1,1]);assert.equal(effects,1)}finally{await db.$executeRawUnsafe('DROP TRIGGER c1_role62_deny_case ON "Case"');await db.$executeRawUnsafe('DROP FUNCTION public.c1_role62_deny_case()')}
  const y=await fixture(a.id,{file:true});let clientEffects=0;assert.equal((await actorClient(app,user,()=>clientEffects++)('clients/[id]',{method:'DELETE',params:{id:y.client.id}})).status,500);assert.equal(clientEffects,1)
  knownBlockers.push({name:'Released Client/Case/Organization clean external files before DB commit',observed:'Synthetic provider stubs invoked before later database refusals on all three paths; no real provider or file was touched',productionSwitchSafe:false})
 })
 await check('outbox absent from released#62 and no implicit runtime grant',async()=>{assert.equal((await db.$queryRaw`SELECT to_regclass('public."DocumentCleanupJob"')::text AS relation`)[0].relation,null)})
 for(const name of ['anon','authenticated','service_role']){
  await db.$executeRawUnsafe('CREATE ROLE '+name+' NOLOGIN')
  await db.$executeRawUnsafe('ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO '+name)
 }
 const outbox=readFileSync(resolve(here,'fixtures/outbox-draft36.sql'),'utf8')
 // The exact Draft36 migration is applied ONLY to this disposable fixture DB,
 // after released-source assertions; it is not part of released#62 or Production.
 const migration=spawnSync(process.env.ISSUE57_ROLE_QA_PSQL,['-X','-v','ON_ERROR_STOP=1','-h','127.0.0.1','-p',target.port,'-U',decodeURIComponent(target.username),'-d','c1_role_qa'],{input:outbox,encoding:'utf8',timeout:30000,env:Object.fromEntries(Object.entries(process.env).filter(([k])=>/^(systemroot|windir|path|temp|tmp)$/i.test(k)))})
 assert.equal(migration.status,0,'exact Draft36 outbox fixture migration must apply')
 await check('separate Draft36 outbox initially denies web; existing migration enables+forces RLS',async()=>{
  for(const name of ['anon','authenticated','service_role']){
   const [m]=await db.$queryRaw`SELECT has_table_privilege(${name},'public."DocumentCleanupJob"','SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER') AS allowed`
   assert.equal(m.allowed,false)
  }
  const [r]=await db.$queryRaw`SELECT relrowsecurity,relforcerowsecurity FROM pg_class WHERE oid='public."DocumentCleanupJob"'::regclass`;assert.equal(r.relrowsecurity,true);assert.equal(r.relforcerowsecurity,true)
  await assert.rejects(app.$queryRawUnsafe('SELECT * FROM "DocumentCleanupJob"'),denied)
  await assert.rejects(app.$executeRawUnsafe('INSERT INTO "DocumentCleanupJob" (id,"organizationId","encryptedPayload","updatedAt") VALUES (\'synthetic-denied\',\'synthetic\',\'synthetic\',now())'),denied)
 })
 let outboxProfile=readFileSync(resolve(here,'fixtures/cleanup-role-profile.sql'),'utf8').replaceAll(':"runtime_role"','"'+roles.web+'"').replaceAll(':"worker_role"','"'+roles.worker+'"').replaceAll(":'runtime_role'","'"+roles.web+"'").replaceAll(":'worker_role'","'"+roles.worker+"'").replace(/^\s*--.*$/gm,'')
 for(const statement of outboxProfile.split(';').map(s=>s.trim()).filter(Boolean))await db.$executeRawUnsafe(statement)
 await check('separate Draft36 outbox web enqueue-only policy accepts initial same-context job, no returning/read/update/delete',async()=>{
  await app.$transaction(async tx=>{await tx.$queryRaw`SELECT set_config('legalhub.cleanup_organization',${a.id},true)`;await tx.$executeRaw`INSERT INTO "DocumentCleanupJob" (id,"organizationId","encryptedPayload","updatedAt") VALUES ('synthetic-enqueue',${a.id},'synthetic-encrypted-placeholder',now())`})
  await assert.rejects(app.$transaction(async tx=>{await tx.$queryRaw`SELECT set_config('legalhub.cleanup_organization',${a.id},true)`;await tx.$queryRaw`INSERT INTO "DocumentCleanupJob" (id,"organizationId","encryptedPayload","updatedAt") VALUES ('synthetic-returning',${a.id},'synthetic',now()) RETURNING id`}),denied)
  await assert.rejects(app.$transaction(async tx=>{await tx.$queryRaw`SELECT set_config('legalhub.cleanup_organization',${a.id},true)`;await tx.$executeRaw`INSERT INTO "DocumentCleanupJob" (id,"organizationId","encryptedPayload",status,attempts,"updatedAt") VALUES ('synthetic-invalid-initial',${a.id},'synthetic','processing',1,now())`}),denied)
  for(const sql of ['SELECT * FROM "DocumentCleanupJob"','UPDATE "DocumentCleanupJob" SET status=\'done\' WHERE false','DELETE FROM "DocumentCleanupJob" WHERE false','TRUNCATE "DocumentCleanupJob"'])await assert.rejects(app.$executeRawUnsafe(sql),denied)
  await assert.rejects(app.$transaction(async tx=>{await tx.$queryRaw`SELECT set_config('legalhub.cleanup_organization',${a.id},true)`;await tx.$executeRaw`INSERT INTO "DocumentCleanupJob" (id,"organizationId","encryptedPayload","updatedAt") VALUES ('synthetic-foreign',${b.id},'synthetic',now())`}),denied)
  await assert.rejects(app.$executeRawUnsafe(`INSERT INTO "DocumentCleanupJob" (id,"organizationId","encryptedPayload","updatedAt") VALUES ('synthetic-missing-context','${a.id}','synthetic',now())`),denied)
 })
 await check('separate Draft36 worker has only select/state updates; no CRM/history/ledger/insert/delete/key move',async()=>{
  assert.equal((await worker.$queryRawUnsafe('SELECT count(*)::int AS n FROM "DocumentCleanupJob"'))[0].n,1)
  await worker.$executeRawUnsafe('UPDATE "DocumentCleanupJob" SET status=\'processing\',attempts=1 WHERE id=\'synthetic-enqueue\'')
  for(const sql of ['SELECT * FROM "User"','SELECT * FROM "Case"','SELECT * FROM "_prisma_migrations"','DELETE FROM "StatusHistory" WHERE false','DELETE FROM "DocumentCleanupJob" WHERE false','INSERT INTO "DocumentCleanupJob"(id) VALUES (\'synthetic-worker-denied\')','UPDATE "DocumentCleanupJob" SET "organizationId"=\'foreign\' WHERE false','SELECT nextval(\'"Employee_id_seq"\')','CREATE TABLE public.forbidden_worker62(id int)'])await assert.rejects(worker.$executeRawUnsafe(sql),denied)
 })
 report.roleSwitchReady=false;report.outboxFixtureOnly=true;report.releasedSourceMutated=false;report.status='PASS';report.expectedKnownBlockers=knownBlockers.length;report.safeHandlerErrorCount=errors.length
}catch(error){report.status='REFUSED';report.failedAfterChecks=checks.length;if(typeof error?.actual==='number')report.assertionActual=error.actual;if(typeof error?.expected==='number')report.assertionExpected=error.expected;report.safeCode=typeof error?.code==='string'?error.code:error?.name||'REFUSED';process.exitCode=1;oldError('ISSUE57_ROLE62_TEST_REFUSED',report.failedAfterChecks,report.safeCode)}finally{for(const app of apps)await app.$disconnect();await db.$disconnect();console.error=oldError;if(process.env.ISSUE57_ROLE_QA_RESULT)writeFileSync(process.env.ISSUE57_ROLE_QA_RESULT,JSON.stringify(report,null,2));process.stdout.write(JSON.stringify(report)+'\n')}
