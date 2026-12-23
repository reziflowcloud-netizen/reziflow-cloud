// Actual #66 handlers/worker plus accepted #58 split-role/RLS fixtures.
// OWNED LOOPBACK SYNTHETIC ONLY. Authentication context and provider delivery are stubs.
import assert from 'node:assert/strict'
import {createRequire} from 'node:module'
import {readFileSync,writeFileSync,mkdtempSync,mkdirSync,rmSync} from 'node:fs'
import {readFile,writeFile} from 'node:fs/promises'
import {resolve,dirname,posix,join} from 'node:path'
import {fileURLToPath} from 'node:url'
import {tmpdir} from 'node:os'
import {spawnSync} from 'node:child_process'
import {randomUUID,randomBytes,createHash} from 'node:crypto'

const here=dirname(fileURLToPath(import.meta.url)),source=resolve(here,'../..')
const revision='62a6e7b218799b1822ca856bbd44232e0f167a8a'
assert.equal(process.env.ISSUE57_ATOMIC_QA,'owned-local-synthetic-only')
process.env.NOTIFICATIONS_ENABLED='true';process.env.NOTIFICATION_EVENTS_ENABLED='true'
process.env.JWT_SECRET=randomBytes(48).toString('base64url')
process.env.DOCUMENT_CLEANUP_ENCRYPTION_KEY=randomBytes(32).toString('base64')
const target=new URL(process.env.ISSUE57_ATOMIC_QA_URL||'about:blank')
assert.equal(target.protocol,'postgresql:');assert.equal(target.hostname,'127.0.0.1')
assert.ok(target.port&&target.port!=='5432');assert.equal(target.pathname,'/deletion_qa');assert.equal(target.search+target.hash,'')
const depRoot=resolve(process.env.ISSUE57_ATOMIC_QA_DEPENDENCY_ROOT||source)
assert.equal(spawnSync('git',['-C',source,'diff','--exit-code',revision,'--','src','prisma','certs','scripts/document-cleanup-worker.mjs','scripts/security/cleanup-role-profile.sql','package.json','package-lock.json','next.config.js'],{encoding:'utf8'}).status,0,'exact #66 application, worker, migration and client inputs must remain preserved')
for(const name of ['package.json','package-lock.json','prisma/schema.prisma'])assert.equal(readFileSync(resolve(depRoot,name),'utf8').replaceAll('\r\n','\n'),readFileSync(resolve(source,name),'utf8').replaceAll('\r\n','\n'))
const pins=JSON.parse(readFileSync(join(here,'fixtures/source-pins.json'),'utf8'))
for(const [file,pin] of Object.entries(pins.files)){
 const bytes=readFileSync(resolve(source,file)),value=pin.mode==='bytes'?bytes:Buffer.from(bytes.toString('utf8').replaceAll('\r\n','\n'))
 assert.equal(createHash('sha256').update(value).digest('hex'),pin.sha256,'exact reviewed source/fixture '+file)
}
const require=createRequire(resolve(depRoot,'package.json'))
const {PrismaClient,Prisma}=require('@prisma/client'),{NextRequest}=require('next/server'),ts=require('typescript')
assert.equal(Prisma.prismaVersion.client,'5.22.0')
const profile=JSON.parse(readFileSync(join(here,'fixtures/runtime-role-profile.json'),'utf8'))
const baseline=JSON.parse(readFileSync(join(here,'fixtures/crm-rls-baseline.json'),'utf8'))
const roles={web:'c1_atomic_web_'+randomUUID().replaceAll('-',''),worker:'c1_atomic_worker_'+randomUUID().replaceAll('-','')}
const passwords={web:randomBytes(24).toString('hex'),worker:randomBytes(24).toString('hex')}
const db=new PrismaClient({datasourceUrl:target.href,log:[]}),apps=[]
const checks=[],errors=[],report={event:'ISSUE57_ATOMIC66_LOCAL_RESULTS',version:1,source:revision,fixtureSource:pins.fixture58,status:'RUNNING',driverVersion:Prisma.prismaVersion.client,actualApplicationHandlers:true,actualWorker:true,authContextStubbed:true,loopbackSyntheticFixture:true,providerCalls:0,productionConnections:0,productionChanges:0,checks}
const oldError=console.error;console.error=()=>errors.push('SAFE_HANDLER_ERROR')
// A malformed query/constraint failure must never masquerade as an ACL refusal.
const denied=e=>e?.meta?.code==='42501'
async function check(name,run){report.currentCheck=name;await run();checks.push({name,status:'PASS'});delete report.currentCheck}
function actorClient(client,actor,effect=async()=>true){
 const cache=new Map()
 function load(path){
  const key=posix.normalize(path).replace(/\.ts$/,'')
  if(key==='src/lib/prisma')return {prisma:client}
  if(key==='src/lib/auth')return {getUser:async()=>actor,getOrganizationId:u=>u.organizationId}
  if(key==='src/lib/assignmentDelivery')return {dispatchAssignmentPush:async()=>{}}
  if(key==='src/lib/cloudinary')return {deleteCloudinaryResource:effect}
  if(key==='src/lib/dropbox')return {getDropboxSettings:()=>({accessToken:''}),deleteDropboxFile:effect}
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
async function sqlFile(file,roleBindings={}){
 let sql=readFileSync(resolve(source,file),'utf8')
 for(const [key,value] of Object.entries(roleBindings))sql=sql.replaceAll(':"'+key+'"','"'+value+'"').replaceAll(":'"+key+"'","'"+value+"'")
 sql=sql.replace(/^\s*--.*$/gm,'')
 for(const statement of sql.split(';').map(s=>s.trim()).filter(Boolean))await db.$executeRawUnsafe(statement)
}
async function fixture(org,{file=false,archive=true}={}){
 const client=await db.client.create({data:{organizationId:org,firstName:'SYNTHETIC',lastName:'Atomic66'}})
 const item=await db.case.create({data:{organizationId:org,clientId:client.id,status:archive?'Архив':'В работе'}})
 await db.payment.create({data:{caseId:item.id,amount:1}})
 const comment=await db.comment.create({data:{caseId:item.id,text:'SYNTHETIC',author:'SYNTHETIC'}})
 await db.statusHistory.create({data:{caseId:item.id,toStatus:'SYNTHETIC',changedBy:'SYNTHETIC'}})
 await db.commentRevision.create({data:{commentId:comment.id,previousText:'SYNTHETIC',version:1,editorId:1,editorName:'SYNTHETIC'}})
 const doc=await db.caseDocument.create({data:{caseId:item.id,name:'SYNTHETIC',publicId:file?'synthetic-no-provider-'+randomUUID():'local:unused-synthetic',storageProvider:'cloudinary'}})
 return {client,item,comment,doc}
}
const snapshot=x=>Promise.all([db.client.count({where:{id:x.client.id}}),db.case.count({where:{id:x.item.id}}),db.payment.count({where:{caseId:x.item.id}}),db.comment.count({where:{caseId:x.item.id}}),db.statusHistory.count({where:{caseId:x.item.id}}),db.commentRevision.count({where:{commentId:x.comment.id}}),db.caseDocument.count({where:{id:x.doc.id}})])
const store=mkdtempSync(join(tmpdir(),'legalhub-atomic66-')),storageId=randomUUID()
process.env.DOCUMENT_CLEANUP_LOCAL_ROOT=store;process.env.DOCUMENT_CLEANUP_LOCAL_STORAGE_ID=storageId
mkdirSync(join(store,'uploads'));writeFileSync(join(store,'.legalhub-cleanup-storage-id'),storageId)
try{
 const tables=(await db.$queryRaw`SELECT tablename FROM pg_tables WHERE schemaname='public' AND tablename<>'_prisma_migrations'`).map(x=>x.tablename)
 assert.deepEqual(tables.sort(),[...profile.crud,...profile.directSelectInsertOnly,'DocumentCleanupJob'].sort())
 assert.equal(tables.length,53);report.applicationTables=53;report.directAppendOnlyTables=3
 for(const [kind,name] of Object.entries(roles))await db.$executeRawUnsafe(`CREATE ROLE "${name}" LOGIN PASSWORD '${passwords[kind]}' NOINHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS CONNECTION LIMIT 6`)
 await db.$executeRawUnsafe('REVOKE CREATE,TEMPORARY ON DATABASE deletion_qa FROM PUBLIC');await db.$executeRawUnsafe('REVOKE CREATE ON SCHEMA public FROM PUBLIC')
 for(const name of Object.values(roles)){await db.$executeRawUnsafe(`GRANT CONNECT ON DATABASE deletion_qa TO "${name}"`);await db.$executeRawUnsafe(`GRANT USAGE ON SCHEMA public TO "${name}"`)}
 for(const name of profile.crud)await db.$executeRawUnsafe(`GRANT SELECT,INSERT,UPDATE,DELETE ON public."${name}" TO "${roles.web}"`)
 for(const name of profile.directSelectInsertOnly)await db.$executeRawUnsafe(`GRANT SELECT,INSERT ON public."${name}" TO "${roles.web}"`)
 await db.$executeRawUnsafe(`GRANT USAGE ON ALL SEQUENCES IN SCHEMA public TO "${roles.web}"`)
 const appUrl=new URL(target);appUrl.username=roles.web;appUrl.password=passwords.web;appUrl.searchParams.set('connection_limit','4')
 const app=new PrismaClient({datasourceUrl:appUrl.href,log:[{emit:'event',level:'query'}]});apps.push(app)
 const statusQueries=[];app.$on('query',e=>{if(e.query.includes('"CaseStatus"'))statusQueries.push({sql:e.query,params:e.params})})
 const workerUrl=new URL(target);workerUrl.username=roles.worker;workerUrl.password=passwords.worker;workerUrl.searchParams.set('connection_limit','1')
 const worker=new PrismaClient({datasourceUrl:workerUrl.href,log:[]});apps.push(worker)
 await check('distinct actual web/worker identities have no admin flags, memberships or relation ownership',async()=>{
  for(const [client,name] of [[app,roles.web],[worker,roles.worker]]){
   const [m]=await client.$queryRaw`SELECT current_user AS role,session_user AS session,rolsuper,rolcreatedb,rolcreaterole,rolreplication,rolbypassrls,rolinherit,(SELECT count(*)::int FROM pg_auth_members WHERE member=r.oid) AS memberships,(SELECT count(*)::int FROM pg_class WHERE relowner=r.oid) AS owns FROM pg_roles r WHERE rolname=current_user`
   assert.equal(m.role,name);assert.equal(m.session,name);for(const n of ['rolsuper','rolcreatedb','rolcreaterole','rolreplication','rolbypassrls','rolinherit'])assert.equal(m[n],false);assert.equal(m.memberships,0);assert.equal(m.owns,0)
  }
 })
 for(const name of baseline.tables)await db.$executeRawUnsafe('ALTER TABLE public."'+name+'" ENABLE ROW LEVEL SECURITY')
 await check('historical enabled/no-policy baseline refuses web rather than bypassing RLS',async()=>{await assert.rejects(app.organization.create({data:{name:'SYNTHETIC refused',slug:'refused-'+randomUUID()}}),/row-level security/i)})
 await sqlFile('tests/issue57-atomic66/fixtures/crm-runtime-rls-profile.sql',{runtime_role:roles.web})
 report.reviewOnlyRlsPolicySimulated=true;report.historicalBaselineTables=baseline.tables.length;report.rowTenantIsolationSuppliedByRole=false
 const organization=()=>app.organization.create({data:{name:'SYNTHETIC',slug:'synthetic-'+randomUUID(),notificationAutomationEnabled:true,notificationAutomationActivatedAt:new Date(0)}})
 const a=await organization(),b=await organization()
 const user=await app.user.create({data:{organizationId:a.id,name:'SYNTHETIC',email:randomUUID()+'@example.invalid',password:'no-login',role:'owner'}})
 const other=await app.user.create({data:{organizationId:b.id,name:'SYNTHETIC',email:randomUUID()+'@example.invalid',password:'no-login',role:'owner'}})
 let effects=0,onRemove=async()=>true
 const asUser=actorClient(app,user,async(...args)=>{effects++;return onRemove(...args)}),workerModule=asUser.module('src/lib/documentCleanupWorker'),cleanup=asUser.module('src/lib/documentCleanup')
 await check('normal core reads/tasks/notifications and sequences work without history DELETE',async()=>{
  await app.employee.create({data:{organizationId:a.id,name:'SYNTHETIC',userId:user.id}})
  for(const path of ['leads','clients','cases','tasks','notifications'])assert.equal((await asUser(path)).status,200,path)
  assert.equal((await asUser('tasks',{method:'POST',headers:{'X-LegalHub-Create-Request':randomUUID()},body:{title:'SYNTHETIC',assignedToId:user.id,dueDate:'2026-12-23'}})).status,200)
  await app.notification.create({data:{organizationId:a.id,userId:user.id,type:'lead_assigned',title:'SYNTHETIC',body:'SYNTHETIC',entityType:'lead',entityId:'synthetic',deepLink:'/leads',dedupeKey:randomUUID()}})
  assert.equal((await asUser('notifications',{method:'PATCH',body:{all:true}})).status,200)
 })
 const statusA=await db.caseStatus.create({data:{organizationId:a.id,name:'В работе'}})
 await db.caseStatus.create({data:{organizationId:b.id,name:'W toku'}})
 const c=await app.client.create({data:{organizationId:a.id,firstName:'SYNTHETIC',lastName:'Bulk'}})
 const item=await app.case.create({data:{organizationId:a.id,clientId:c.id,status:'W toku',assignedToId:user.id}})
 const foreignClient=await db.client.create({data:{organizationId:b.id,firstName:'SYNTHETIC',lastName:'Foreign'}})
 const foreignCase=await db.case.create({data:{organizationId:b.id,clientId:foreignClient.id,status:'W toku',assignedToId:other.id}})
 const bulkBody=record=>({action:'unassign_employee',selection:{mode:'snapshot_v2',records:[{id:record.id,updatedAt:record.updatedAt.toISOString()}],filters:{search:'',activeFilter:statusA.name}},staffScope:'all'})
 await check('#62 filtered bulk keeps organization CaseStatus predicate and rejects foreign snapshot',async()=>{
  statusQueries.length=0;const r=await asUser('cases/bulk',{method:'POST',body:bulkBody(item)});assert.equal(r.status,200);assert.equal(r.body.matched,1);assert.equal(r.body.updated,1)
  assert.ok(statusQueries.length>0);assert.ok(statusQueries.every(q=>q.sql.includes('"organizationId"')&&JSON.parse(q.params).includes(a.id)&&!JSON.parse(q.params).includes(b.id)))
  assert.equal((await asUser('cases/bulk',{method:'POST',body:bulkBody(foreignCase)})).status,409);assert.equal((await db.case.findUnique({where:{id:foreignCase.id}})).assignedToId,other.id)
  report.filteredBulkCaseStatusQueryScopePrivatelyVerified=true
 })
 await check('missing existing CaseStatus SELECT still refuses bulk atomically',async()=>{
  const x=await db.case.create({data:{organizationId:a.id,clientId:c.id,status:'W toku',assignedToId:user.id}})
  await db.$executeRawUnsafe(`REVOKE SELECT ON public."CaseStatus" FROM "${roles.web}"`)
  try{assert.equal((await asUser('cases/bulk',{method:'POST',body:bulkBody(x)})).status,500);const after=await db.case.findUnique({where:{id:x.id}});assert.equal(after.assignedToId,user.id);assert.equal(+after.updatedAt,+x.updatedAt)}finally{await db.$executeRawUnsafe(`GRANT SELECT ON public."CaseStatus" TO "${roles.web}"`)}
 })
 await check('raw administration, ledger and direct history mutation remain denied',async()=>{
  for(const sql of ['CREATE TABLE public.forbidden_atomic66(id int)','CREATE SCHEMA forbidden_atomic66','ALTER TABLE public."Lead" ADD COLUMN forbidden_atomic66 int','TRUNCATE public."Lead"','SELECT * FROM public."_prisma_migrations"',`SET ROLE "${decodeURIComponent(target.username)}"`,'CREATE ROLE forbidden_atomic66','UPDATE public."LeadContactHistory" SET note=\'forbidden\'','DELETE FROM public."LeadContactHistory" WHERE false','DELETE FROM public."StatusHistory" WHERE false','DELETE FROM public."CommentRevision" WHERE false'])await assert.rejects(app.$executeRawUnsafe(sql),denied)
 })
 await check('API tenant/admin/archive refusals preserve foreign and active records',async()=>{
  const x=await fixture(a.id,{archive:false}),foreign=await fixture(b.id)
  assert.equal((await asUser('cases/[id]',{method:'DELETE',params:{id:foreign.item.id}})).status,404);assert.equal((await asUser('clients/[id]',{method:'DELETE',params:{id:foreign.client.id}})).status,404)
  assert.equal((await asUser('cases/[id]',{method:'DELETE',params:{id:x.item.id}})).status,409)
  assert.equal((await actorClient(app,{...user,role:'employee'})('clients/[id]',{method:'DELETE',params:{id:x.client.id}})).status,403)
  assert.deepEqual(await snapshot(x),[1,1,1,1,1,1,1]);assert.deepEqual(await snapshot(foreign),[1,1,1,1,1,1,1])
 })
 await check('signed shared-demo without sessionMode is denied DELETE by actual unchanged middleware',async()=>{
  const token=await asUser.module('src/lib/authToken').signToken({...user,sharedDemo:true})
  const middleware=asUser.module('src/middleware').middleware
  for(const path of ['/api/clients/synthetic','/api/cases/synthetic','/api/organizations/synthetic']){
   const response=await middleware(new NextRequest('http://127.0.0.1'+path,{method:'DELETE',headers:{cookie:'auth-token='+token}}));assert.equal(response.status,403)
  }
 })
 await check('Client deletion now succeeds atomically through existing history cascades',async()=>{
  const x=await fixture(a.id),before=effects;assert.equal((await asUser('clients/[id]',{method:'DELETE',params:{id:x.client.id}})).status,200);assert.deepEqual(await snapshot(x),[0,0,0,0,0,0,0]);assert.equal(effects,before)
  await assert.rejects(app.$executeRawUnsafe('DELETE FROM "StatusHistory" WHERE false'),denied)
 })
 await check('fileless archived Case deletion preserves existing cascade policy',async()=>{
  const x=await fixture(a.id),before=effects;assert.equal((await asUser('cases/[id]',{method:'DELETE',params:{id:x.item.id}})).status,200);assert.deepEqual(await snapshot(x),[1,0,0,0,0,0,0]);assert.equal(effects,before)
 })
 await check('missing outbox INSERT refuses before deleting Client/Case/Organization children or files',async()=>{
  for(const kind of ['clients','cases','organizations']){
   const org=kind==='organizations'?await organization():a,x=await fixture(org.id,{file:true}),before=await snapshot(x),count=effects,jobs=await db.documentCleanupJob.count()
   assert.equal((await asUser(kind+'/[id]',{method:'DELETE',params:{id:kind==='organizations'?org.id:kind==='clients'?x.client.id:x.item.id}})).status,500)
   assert.deepEqual(await snapshot(x),before);assert.equal(await db.documentCleanupJob.count(),jobs);assert.equal(effects,count);assert.equal(await db.organization.count({where:{id:org.id}}),1)
  }
 })
 const [outboxRls]=await db.$queryRaw`SELECT relrowsecurity,relforcerowsecurity FROM pg_class WHERE oid='public."DocumentCleanupJob"'::regclass`
 assert.equal(outboxRls.relrowsecurity,true);assert.equal(outboxRls.relforcerowsecurity,true)
 await check('exact migration revokes managed Data API defaults while preserving FORCE RLS',async()=>{
  for(const name of ['anon','authenticated','service_role']){
   const [row]=await db.$queryRaw`SELECT has_table_privilege(${name},'public."DocumentCleanupJob"','SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER') AS allowed`;assert.equal(row.allowed,false)
  }
 })
 await sqlFile('scripts/security/cleanup-role-profile.sql',{runtime_role:roles.web,worker_role:roles.worker})
 await check('exact #66 outbox profile remains enqueue-only web and separate bounded worker',async()=>{
  await workerModule.assertCleanupWorker(worker,roles.worker)
  await assert.rejects(workerModule.assertCleanupWorker(db,roles.worker),/CLEANUP_WORKER_ROLE_REFUSED/)
  for(const sql of ['SELECT * FROM "DocumentCleanupJob"','UPDATE "DocumentCleanupJob" SET status=\'done\' WHERE false','DELETE FROM "DocumentCleanupJob" WHERE false','TRUNCATE "DocumentCleanupJob"'])await assert.rejects(app.$executeRawUnsafe(sql),denied)
  for(const sql of ['SELECT * FROM "User"','SELECT * FROM "Case"','SELECT * FROM "_prisma_migrations"','DELETE FROM "StatusHistory" WHERE false','DELETE FROM "DocumentCleanupJob" WHERE false','INSERT INTO "DocumentCleanupJob"(id) VALUES (\'forbidden\')','UPDATE "DocumentCleanupJob" SET "organizationId"=\'foreign\' WHERE false','SELECT nextval(\'"Employee_id_seq"\')','CREATE TABLE public.forbidden_worker66(id int)'])await assert.rejects(worker.$executeRawUnsafe(sql),denied)
  for(const mode of ['missing','foreign','noninitial','returning'])await assert.rejects(app.$transaction(async tx=>{
   if(mode!=='missing')await tx.$queryRaw`SELECT set_config('legalhub.cleanup_organization',${a.id},true)`
   const organizationId=mode==='foreign'?b.id:a.id,status=mode==='noninitial'?'processing':'pending',id=randomUUID()
   if(mode==='returning')await tx.$queryRaw`INSERT INTO "DocumentCleanupJob" (id,"organizationId","encryptedPayload",status,"updatedAt") VALUES (${id},${organizationId},'synthetic',${status},now()) RETURNING id`
   else await tx.$executeRaw`INSERT INTO "DocumentCleanupJob" (id,"organizationId","encryptedPayload",status,"updatedAt") VALUES (${id},${organizationId},'synthetic',${status},now())`
  }),denied)
 })
 await check('worker guard refuses column, sequence, schema and role drift without weakening grants',async()=>{
  for(const [grant,revoke] of [['GRANT SELECT(password) ON public."User" TO ','REVOKE SELECT(password) ON public."User" FROM '],['GRANT UPDATE("organizationId") ON public."DocumentCleanupJob" TO ','REVOKE UPDATE("organizationId") ON public."DocumentCleanupJob" FROM '],['GRANT USAGE ON SEQUENCE public."Employee_id_seq" TO ','REVOKE USAGE ON SEQUENCE public."Employee_id_seq" FROM '],['GRANT CREATE ON SCHEMA public TO ','REVOKE CREATE ON SCHEMA public FROM ']]){
   await db.$executeRawUnsafe(grant+'"'+roles.worker+'"');try{await assert.rejects(workerModule.assertCleanupWorker(worker,roles.worker),/CLEANUP_WORKER_ROLE_REFUSED/)}finally{await db.$executeRawUnsafe(revoke+'"'+roles.worker+'"')}
  }
  await workerModule.assertCleanupWorker(worker,roles.worker)
 })
 await check('late database failures roll back every Client/Case/Organization child, revision and outbox with zero file effects',async()=>{
  await db.$executeRawUnsafe(`CREATE FUNCTION public.synthetic_deny_atomic66() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'SYNTHETIC late denial' USING ERRCODE='42501'; END $$`)
  await db.$executeRawUnsafe('CREATE TRIGGER synthetic_deny_atomic66 BEFORE DELETE ON "Case" FOR EACH ROW EXECUTE FUNCTION public.synthetic_deny_atomic66()')
  try{for(const kind of ['clients','cases','organizations']){
   const org=kind==='organizations'?await organization():a,x=await fixture(org.id,{file:true}),before=await snapshot(x),count=effects,jobs=await db.documentCleanupJob.count()
   assert.deepEqual(before,[1,1,1,1,1,1,1]);assert.equal((await asUser(kind+'/[id]',{method:'DELETE',params:{id:kind==='organizations'?org.id:kind==='clients'?x.client.id:x.item.id}})).status,500)
   assert.deepEqual(await snapshot(x),before);assert.equal(await db.documentCleanupJob.count(),jobs);assert.equal(effects,count);assert.equal(await db.organization.count({where:{id:org.id}}),1)
  }}finally{await db.$executeRawUnsafe('DROP TRIGGER synthetic_deny_atomic66 ON "Case"');await db.$executeRawUnsafe('DROP FUNCTION public.synthetic_deny_atomic66()')}
 })
 async function enqueue(kind='cases'){
  const org=kind==='organizations'?await organization():a,x=await fixture(org.id,{file:true}),count=effects
  const r=await asUser(kind+'/[id]',{method:'DELETE',params:{id:kind==='organizations'?org.id:kind==='clients'?x.client.id:x.item.id}})
  assert.equal(r.status,200);assert.equal(r.body.fileCleanup.status,'pending');assert.equal(effects,count)
  assert.equal(await db.case.count({where:{id:x.item.id}}),0)
  if(kind==='organizations')assert.equal(await db.organization.count({where:{id:org.id}}),0)
  const job=await db.documentCleanupJob.findFirstOrThrow({where:{organizationId:org.id,status:'pending'},orderBy:{createdAt:'desc'}})
  assert.ok(!job.encryptedPayload.includes(x.doc.publicId));return {job,x,org}
 }
 await check('successful Client/Case/Organization deletion enqueues only; dedicated worker sees committed deletions',async()=>{
  for(const kind of ['clients','cases','organizations']){
   const {job,x,org}=await enqueue(kind),count=effects
   onRemove=async()=>{assert.equal(await db.case.count({where:{id:x.item.id}}),0);if(kind==='organizations')assert.equal(await db.organization.count({where:{id:org.id}}),0);return true}
   const r=await cleanup.processDocumentCleanup(worker,[job.id]);assert.equal(r.completed,1);assert.equal(effects,count+1)
   const done=await db.documentCleanupJob.findUniqueOrThrow({where:{id:job.id}});assert.equal(done.status,'done');assert.equal(done.encryptedPayload,'');assert.equal(done.leaseToken,null)
  }
 })
 await check('post-commit provider failure retains encrypted durable job and sanitized error; new worker client retries',async()=>{
  const {job}=await enqueue();onRemove=async()=>{throw Error('SECRET_SYNTHETIC_PROVIDER_BODY')}
  assert.equal((await workerModule.runDocumentCleanupBatch(worker,roles.worker)).completed,0)
  const pending=await db.documentCleanupJob.findUniqueOrThrow({where:{id:job.id}});assert.equal(pending.status,'pending');assert.equal(pending.attempts,1);assert.equal(pending.encryptedPayload,job.encryptedPayload);assert.equal(pending.lastError,'CLEANUP_FAILED');assert.ok(pending.notBefore>new Date())
  assert.ok(!JSON.stringify(pending).includes('SECRET'))
  await db.documentCleanupJob.update({where:{id:job.id},data:{notBefore:new Date(0)}})
  const restarted=new PrismaClient({datasourceUrl:workerUrl.href,log:[]});apps.push(restarted);onRemove=async()=>true
  assert.equal((await workerModule.runDocumentCleanupBatch(restarted,roles.worker)).completed,1)
 })
 await check('concurrent actual worker batches claim one eligible job once while its lease is held',async()=>{
  const {job}=await enqueue();let calls=0,release,started
  const seen=new Promise(r=>started=r),gate=new Promise(r=>release=r)
  onRemove=async()=>{calls++;started();await gate;return true}
  const first=workerModule.runDocumentCleanupBatch(worker,roles.worker)
  try{await Promise.race([seen,new Promise((_,reject)=>setTimeout(()=>reject(Error('LEASE_NOT_OBSERVED')),3000))]);const second=await workerModule.runDocumentCleanupBatch(worker,roles.worker);assert.equal(second.completed,0);assert.equal(calls,1)}finally{release()}
  assert.equal((await first).completed,1);assert.equal((await db.documentCleanupJob.findUniqueOrThrow({where:{id:job.id}})).attempts,1)
  report.workerDeliverySemantics='at-least-once; single live-lease fixture only, no exactly-once claim'
 })
 await check('unexpired lease refuses delivery; expired lease can be recovered without losing encrypted job',async()=>{
  const {job}=await enqueue();let calls=0;onRemove=async()=>{calls++;return true}
  await db.documentCleanupJob.update({where:{id:job.id},data:{status:'processing',leaseToken:randomUUID(),leaseUntil:new Date(Date.now()+60000)}})
  assert.equal((await workerModule.runDocumentCleanupBatch(worker,roles.worker)).completed,0);assert.equal(calls,0)
  await db.documentCleanupJob.update({where:{id:job.id},data:{leaseUntil:new Date(0)}})
  assert.equal((await workerModule.runDocumentCleanupBatch(worker,roles.worker)).completed,1);assert.equal(calls,1)
 })
 await check('retry ceiling moves failed delivery to manual_review and prevents further execution',async()=>{
  const {job}=await enqueue();await db.documentCleanupJob.update({where:{id:job.id},data:{attempts:9}});let calls=0;onRemove=async()=>{calls++;return false}
  assert.equal((await workerModule.runDocumentCleanupBatch(worker,roles.worker)).completed,0)
  const row=await db.documentCleanupJob.findUniqueOrThrow({where:{id:job.id}});assert.equal(row.status,'manual_review');assert.equal(row.attempts,10);assert.ok(row.encryptedPayload);assert.equal(row.lastError,'CLEANUP_FAILED')
  assert.equal((await workerModule.runDocumentCleanupBatch(worker,roles.worker)).completed,0);assert.equal(calls,1)
 })
 await check('wrong encryption key refuses payload before any delivery and preserves retryable ciphertext',async()=>{
  const {job}=await enqueue(),key=process.env.DOCUMENT_CLEANUP_ENCRYPTION_KEY;let calls=0;onRemove=async()=>{calls++;return true}
  process.env.DOCUMENT_CLEANUP_ENCRYPTION_KEY=randomBytes(32).toString('base64')
  try{assert.equal((await workerModule.runDocumentCleanupBatch(worker,roles.worker)).completed,0);assert.equal(calls,0)}finally{process.env.DOCUMENT_CLEANUP_ENCRYPTION_KEY=key}
  const row=await db.documentCleanupJob.findUniqueOrThrow({where:{id:job.id}});assert.equal(row.status,'pending');assert.equal(row.encryptedPayload,job.encryptedPayload)
  await db.documentCleanupJob.update({where:{id:job.id},data:{notBefore:new Date(0)}});assert.equal((await workerModule.runDocumentCleanupBatch(worker,roles.worker)).completed,1)
 })
 await check('isolated local file requires original storage binding; mismatch preserves file, corrected binding cleans post-commit',async()=>{
  const file=join(store,'uploads','synthetic.pdf');await writeFile(file,'SYNTHETIC ONLY')
  const x=await fixture(a.id,{file:true});await db.caseDocument.update({where:{id:x.doc.id},data:{publicId:'local:uploads/synthetic.pdf',storageProvider:'local'}})
  assert.equal((await asUser('cases/[id]/documents/[docId]',{method:'DELETE',params:{id:x.item.id,docId:String(x.doc.id)}})).status,200)
  const job=await db.documentCleanupJob.findFirstOrThrow({where:{organizationId:a.id,status:'pending'},orderBy:{createdAt:'desc'}})
  await writeFile(join(store,'.legalhub-cleanup-storage-id'),'wrong-synthetic-storage')
  assert.equal((await cleanup.processDocumentCleanup(worker,[job.id])).completed,0);assert.equal(await readFile(file,'utf8'),'SYNTHETIC ONLY')
  await writeFile(join(store,'.legalhub-cleanup-storage-id'),storageId);await db.documentCleanupJob.update({where:{id:job.id},data:{notBefore:new Date(0)}})
  assert.equal((await cleanup.processDocumentCleanup(worker,[job.id])).completed,1);await assert.rejects(readFile(file),e=>e.code==='ENOENT')
 })
 await check('actual worker CLI refuses disabled, verbose, missing-key and wrong-role launches; valid isolated local delivery succeeds',async()=>{
  const now=new Date()
  assert.equal(await db.documentCleanupJob.count({where:{attempts:{lt:10},OR:[{status:'pending',notBefore:{lte:now}},{status:'processing',leaseUntil:{lt:now}}]}}),0,'only the next isolated local file may be eligible')
  const file=join(store,'uploads','cli-only.pdf');await writeFile(file,'SYNTHETIC CLI ONLY')
  const x=await fixture(a.id,{file:true});await db.caseDocument.update({where:{id:x.doc.id},data:{publicId:'local:uploads/cli-only.pdf',storageProvider:'local'}})
  assert.equal((await asUser('cases/[id]/documents/[docId]',{method:'DELETE',params:{id:x.item.id,docId:String(x.doc.id)}})).status,200)
  const job=await db.documentCleanupJob.findFirstOrThrow({where:{organizationId:a.id,status:'pending'},orderBy:{createdAt:'desc'}})
  const env=Object.fromEntries(Object.entries(process.env).filter(([k])=>/^(systemroot|windir|path|temp|tmp|home|userprofile|localappdata)$/i.test(k)))
  Object.assign(env,{NODE_ENV:'test',DOCUMENT_CLEANUP_WORKER_ENABLED:'true',DOCUMENT_CLEANUP_WORKER_DATABASE_URL:workerUrl.href,DOCUMENT_CLEANUP_WORKER_ROLE:roles.worker,DOCUMENT_CLEANUP_ENCRYPTION_KEY:process.env.DOCUMENT_CLEANUP_ENCRYPTION_KEY,DOCUMENT_CLEANUP_LOCAL_ROOT:store,DOCUMENT_CLEANUP_LOCAL_STORAGE_ID:storageId})
  for(const delta of [{DOCUMENT_CLEANUP_WORKER_ENABLED:'false'},{DEBUG:'true'},{DOCUMENT_CLEANUP_ENCRYPTION_KEY:''},{DOCUMENT_CLEANUP_WORKER_ROLE:roles.web}]){
   const run=spawnSync(process.execPath,[join(source,'scripts/document-cleanup-worker.mjs')],{cwd:source,env:{...env,...delta},encoding:'utf8',timeout:15000})
   assert.equal(run.status,1);assert.equal(run.stdout.trim(),'');assert.ok(run.stderr.includes('DOCUMENT_CLEANUP_WORKER_REFUSED_OR_UNAVAILABLE'));assert.equal(await readFile(file,'utf8'),'SYNTHETIC CLI ONLY');assert.equal((await db.documentCleanupJob.findUniqueOrThrow({where:{id:job.id}})).attempts,0)
  }
  const run=spawnSync(process.execPath,[join(source,'scripts/document-cleanup-worker.mjs')],{cwd:source,env,encoding:'utf8',timeout:15000})
  assert.equal(run.status,0);const result=JSON.parse(run.stdout);assert.equal(result.event,'document_cleanup_batch');assert.equal(result.completed,1);assert.equal(result.pending,0)
  await assert.rejects(readFile(file),e=>e.code==='ENOENT');assert.equal((await db.documentCleanupJob.findUniqueOrThrow({where:{id:job.id}})).encryptedPayload,'')
  report.actualCliLaunch=true
 })
 report.status='PASS';report.unsafeReproductionsConverted=3;report.historyDeleteGrantAdded=false;report.outboxMigrationChanged=false;report.productionRoleSwitchReady=false;report.safeHandlerErrorCount=errors.length
}catch(error){report.status='REFUSED';report.failedAfterChecks=checks.length;report.safeCode=typeof error?.code==='string'?error.code:error?.name||'REFUSED';if(typeof error?.actual==='number')report.assertionActual=error.actual;if(typeof error?.expected==='number')report.assertionExpected=error.expected;process.exitCode=1;oldError('ISSUE57_ATOMIC66_TEST_REFUSED',report.failedAfterChecks,report.safeCode)}finally{
 for(const client of apps)await client.$disconnect();await db.$disconnect();console.error=oldError
 assert.ok(resolve(store).startsWith(resolve(tmpdir())+require('node:path').sep+'legalhub-atomic66-'));rmSync(store,{recursive:true,force:true})
 if(process.env.ISSUE57_ATOMIC_QA_RESULT)writeFileSync(process.env.ISSUE57_ATOMIC_QA_RESULT,JSON.stringify(report,null,2));process.stdout.write(JSON.stringify(report)+'\n')
}
