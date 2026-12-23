import assert from 'node:assert/strict'
import test from 'node:test'
import { randomBytes,randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import {mkdtemp,writeFile,mkdir,readFile,rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import path from 'node:path'
import { PrismaClient } from '@prisma/client'
import { routeClient } from './route-client-qa.mjs'

const target=new URL(process.env.DELETION_QA_URL||'about:blank')
assert.equal(target.hostname,'127.0.0.1');assert.ok(target.port&&target.port!=='5432');assert.equal(target.pathname,'/deletion_qa');assert.equal(target.search+target.hash,'')
const db=new PrismaClient({datasourceUrl:target.href}),role='lh_deletion_qa_'+randomUUID().replaceAll('-','')
const profile=JSON.parse(readFileSync(new URL('./fixtures/runtime-role-profile.json',import.meta.url),'utf8'))
process.env.DOCUMENT_CLEANUP_ENCRYPTION_KEY=randomBytes(32).toString('base64')
const localStore=await mkdtemp(path.join(tmpdir(),'legalhub-outbox-local-'))
process.env.DOCUMENT_CLEANUP_LOCAL_ROOT=localStore
process.env.DOCUMENT_CLEANUP_LOCAL_STORAGE_ID=randomUUID()
await writeFile(path.join(localStore,'.legalhub-cleanup-storage-id'),process.env.DOCUMENT_CLEANUP_LOCAL_STORAGE_ID)
let limited,worker,workerRole
test.after(async()=>{assert.ok(path.resolve(localStore).startsWith(path.resolve(tmpdir())+path.sep+'legalhub-outbox-local-'));await rm(localStore,{recursive:true,force:true})})
test.after(async()=>{await limited?.$disconnect();await worker?.$disconnect();for(const name of ['cleanup_runtime_enqueue','cleanup_worker_select','cleanup_worker_update'])await db.$executeRawUnsafe('DROP POLICY IF EXISTS '+name+' ON public."DocumentCleanupJob"');if(workerRole){await db.$executeRawUnsafe(`DROP OWNED BY "${workerRole}"`);await db.$executeRawUnsafe(`DROP ROLE "${workerRole}"`)}await db.$executeRawUnsafe(`DROP OWNED BY "${role}"`);await db.$executeRawUnsafe(`DROP ROLE "${role}"`);await db.$disconnect()})
test('real PostgreSQL atomic deletion, existing restricted grants and post-commit file cleanup',async t=>{
  const [rls]=await db.$queryRaw`SELECT relrowsecurity,relforcerowsecurity FROM pg_class WHERE oid='public."DocumentCleanupJob"'::regclass`
  assert.equal(rls.relrowsecurity,true);assert.equal(rls.relforcerowsecurity,true)
  for(const name of ['anon','authenticated','service_role']){
    const [present]=await db.$queryRaw`SELECT 1 FROM pg_roles WHERE rolname=${name}`
    if(present){const [rights]=await db.$queryRaw`SELECT has_table_privilege(${name},'public."DocumentCleanupJob"','SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER') AS accessible`;assert.equal(rights.accessible,false,'Managed Data API defaults must not expose outbox')}
  }
  await db.$executeRawUnsafe(`CREATE ROLE "${role}" LOGIN PASSWORD 'synthetic-only' NOINHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS`)
  await db.$executeRawUnsafe(`GRANT CONNECT ON DATABASE deletion_qa TO "${role}"`);await db.$executeRawUnsafe(`GRANT USAGE ON SCHEMA public TO "${role}"`)
  for(const name of profile.crud)await db.$executeRawUnsafe(`GRANT SELECT,INSERT,UPDATE,DELETE ON public."${name}" TO "${role}"`)
  for(const name of profile.directSelectInsertOnly)await db.$executeRawUnsafe(`GRANT SELECT,INSERT ON public."${name}" TO "${role}"`)
  await db.$executeRawUnsafe(`GRANT USAGE ON ALL SEQUENCES IN SCHEMA public TO "${role}"`)
  const limitedUrl=new URL(target);limitedUrl.username=role;limitedUrl.password='synthetic-only';limited=new PrismaClient({datasourceUrl:limitedUrl.href})
  assert.equal((await limited.$queryRaw`SELECT current_user AS role`)[0].role,role)
  const organization=()=>db.organization.create({data:{name:'Synthetic deletion',slug:'delete-'+randomUUID()}})
  const [a,b]=await Promise.all([organization(),organization()])
  const actor={id:1,organizationId:a.id,role:'owner',email:'synthetic@example.test'}
  let effects=0,onRemove=async()=>true
  const mocks={'src/lib/cloudinary':{deleteCloudinaryResource:async(...args)=>{effects++;return onRemove(...args)}},'src/lib/dropbox':{getDropboxSettings:s=>({accessToken:s?.dropboxAccessToken||''}),deleteDropboxFile:async()=>{effects++;return onRemove()}}}
  const admin=routeClient(db,actor,mocks),restricted=routeClient(limited,actor,mocks)
  async function fixture(org=a.id,{file=false,archive=true}={}){
    const client=await db.client.create({data:{organizationId:org,firstName:'Synthetic',lastName:'Only'}})
    const item=await db.case.create({data:{organizationId:org,clientId:client.id,status:archive?'Архив':'В работе'}})
    await db.payment.create({data:{caseId:item.id,amount:1}})
    await db.statusHistory.create({data:{caseId:item.id,toStatus:'Synthetic',changedBy:'Synthetic'}})
    const comment=await db.comment.create({data:{caseId:item.id,text:'Synthetic',author:'Synthetic'}})
    await db.commentRevision.create({data:{commentId:comment.id,version:1,previousText:'Before edit',editorId:actor.id,editorName:'Synthetic'}})
    const doc=await db.caseDocument.create({data:{caseId:item.id,name:'Synthetic',publicId:file?'synthetic-'+randomUUID():'local:unused-synthetic',storageProvider:'cloudinary'}})
    const task=await db.task.create({data:{organizationId:org,title:'Synthetic',description:JSON.stringify({quickCaseTask:{caseId:item.id}})}})
    return {client,item,doc,task,comment}
  }
  const snapshot=async x=>Promise.all([db.client.count({where:{id:x.client.id}}),db.case.count({where:{id:x.item.id}}),db.payment.count({where:{caseId:x.item.id}}),db.statusHistory.count({where:{caseId:x.item.id}}),db.comment.count({where:{caseId:x.item.id}}),db.caseDocument.count({where:{caseId:x.item.id}}),db.commentRevision.count({where:{commentId:x.comment.id}})])
  await t.test('restricted Client deletion uses existing parent cascades without history DELETE rights',async()=>{
    const x=await fixture(),response=await restricted('clients/[id]',{method:'DELETE',params:{id:x.client.id}})
    assert.equal(response.status,200);assert.deepEqual(await snapshot(x),[0,0,0,0,0,0,0]);assert.equal(effects,0)
    await assert.rejects(limited.$executeRawUnsafe('DELETE FROM "StatusHistory" WHERE false'),error=>error.meta?.code==='42501')
  })
  await t.test('success commits all DB changes before cleanup; failures are durable and encrypted',async()=>{
    const x=await fixture(a.id,{file:true});onRemove=async()=>{assert.equal(await db.case.count({where:{id:x.item.id}}),0);assert.equal(await db.client.count({where:{id:x.client.id}}),0);throw Error('SECRET_PROVIDER_ERROR')}
    const response=await admin('clients/[id]',{method:'DELETE',params:{id:x.client.id}})
    assert.equal(response.status,200);assert.equal(response.body.fileCleanup.status,'pending');assert.deepEqual(await snapshot(x),[0,0,0,0,0,0,0]);assert.equal(effects,0,'web runtime must never process files inline')
    const jobs=await db.documentCleanupJob.findMany({where:{organizationId:a.id,status:'pending'}});assert.equal(jobs.length,1);assert.ok(!jobs[0].encryptedPayload.includes(x.doc.publicId));assert.ok(!JSON.stringify(response.body).includes('SECRET'))
    const failed=await admin.module('src/lib/documentCleanup').processDocumentCleanup(db,[jobs[0].id]);assert.equal(failed.pending,1)
    await db.documentCleanupJob.update({where:{id:jobs[0].id},data:{notBefore:new Date(0)}})
    const result=await admin.module('src/lib/documentCleanup').processDocumentCleanup(db,[jobs[0].id],async()=>true)
    assert.equal(result.completed,1);assert.equal((await db.documentCleanupJob.findUnique({where:{id:jobs[0].id}})).encryptedPayload,'')
  })
  await t.test('concurrent Case tenant change cannot escape Client cascade ownership check',async()=>{
    const x=await fixture(),before=await snapshot(x),count=effects
    let removing
    await db.$transaction(async tx=>{
      await tx.$queryRaw`SELECT id FROM "Case" WHERE id=${x.item.id} FOR UPDATE`
      removing=restricted('clients/[id]',{method:'DELETE',params:{id:x.client.id}})
      let blocked=false
      for(let attempt=0;attempt<100;attempt++){
        // PostgreSQL caches activity snapshots inside the polling transaction.
        // Refresh observation, not the row lock or the authorization under test.
        await tx.$queryRaw`SELECT pg_stat_clear_snapshot()::text`
        const [row]=await tx.$queryRaw`SELECT EXISTS (SELECT 1 FROM pg_stat_activity WHERE usename=${role} AND wait_event_type='Lock' AND query LIKE 'SELECT id FROM "Case" WHERE "clientId"%') AS blocked`
        if(row.blocked){blocked=true;break}await new Promise(r=>setTimeout(r,20))
      }
      assert.equal(blocked,true,'deletion must wait on the real Case row lock')
      await tx.case.update({where:{id:x.item.id},data:{organizationId:b.id}})
    },{timeout:10000})
    assert.equal((await removing).status,500);assert.deepEqual(await snapshot(x),before);assert.equal(effects,count)
  })
  await t.test('Organization refuses a foreign Case pointing to its Client before any cascade',async()=>{
    const org=await organization(),x=await fixture(org.id,{file:true}),before=await snapshot(x),count=effects
    await db.case.update({where:{id:x.item.id},data:{organizationId:b.id}})
    assert.equal((await admin('organizations/[id]',{method:'DELETE',params:{id:org.id}})).status,500)
    assert.deepEqual(await snapshot(x),before);assert.equal(await db.organization.count({where:{id:org.id}}),1);assert.equal(effects,count)
  })
  await t.test('archival, role and tenant checks preserved; restricted Case deletion succeeds with existing cascades',async()=>{
    const x=await fixture(a.id,{archive:false})
    assert.equal((await restricted('cases/[id]',{method:'DELETE',params:{id:x.item.id}})).status,409)
    assert.equal((await routeClient(limited,{...actor,role:'employee'},mocks)('cases/[id]',{method:'DELETE',params:{id:x.item.id}})).status,403)
    const foreign=await fixture(b.id)
    assert.equal((await restricted('cases/[id]',{method:'DELETE',params:{id:foreign.item.id}})).status,404)
    assert.equal((await restricted('clients/[id]',{method:'DELETE',params:{id:foreign.client.id}})).status,404)
    await db.case.update({where:{id:x.item.id},data:{status:'Архив'}})
    const result=await restricted('cases/[id]',{method:'DELETE',params:{id:x.item.id}})
    assert.equal(result.status,200);assert.equal(result.body.deletedTasks,1);assert.equal(await db.case.count({where:{id:x.item.id}}),0);assert.equal(await db.case.count({where:{id:foreign.item.id}}),1)
  })
  await t.test('forced late DB failure rolls back outbox and children before any file effect',async()=>{
    const x=await fixture(a.id,{file:true}),before=await snapshot(x),count=effects,beforeJobs=await db.documentCleanupJob.count({where:{organizationId:a.id}})
    assert.deepEqual(before,[1,1,1,1,1,1,1])
    await db.$executeRawUnsafe(`CREATE FUNCTION public.synthetic_deny_case_delete() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'synthetic late denial' USING ERRCODE='42501'; END $$`)
    await db.$executeRawUnsafe('CREATE TRIGGER synthetic_deny_case_delete BEFORE DELETE ON "Case" FOR EACH ROW EXECUTE FUNCTION public.synthetic_deny_case_delete()')
    try{
      const response=await admin('clients/[id]',{method:'DELETE',params:{id:x.client.id}});assert.equal(response.status,500);assert.deepEqual(await snapshot(x),before);assert.equal(effects,count)
      assert.equal(await db.documentCleanupJob.count({where:{organizationId:a.id}}),beforeJobs)
      assert.equal((await admin('cases/[id]',{method:'DELETE',params:{id:x.item.id}})).status,500);assert.deepEqual(await snapshot(x),before);assert.equal(effects,count)
      assert.equal(await db.documentCleanupJob.count({where:{organizationId:a.id}}),beforeJobs)
    }finally{await db.$executeRawUnsafe('DROP TRIGGER synthetic_deny_case_delete ON "Case"');await db.$executeRawUnsafe('DROP FUNCTION public.synthetic_deny_case_delete()')}
  })
  await t.test('Organization rollback protects children/files; successful cleanup sees committed deletion',async()=>{
    const org=await organization(),x=await fixture(org.id),before=await snapshot(x),count=effects
    assert.equal((await restricted('organizations/[id]',{method:'DELETE',params:{id:org.id}})).status,500);assert.deepEqual(await snapshot(x),before);assert.equal(effects,count)
    const remote=await fixture(org.id,{file:true});onRemove=async()=>{assert.equal(await db.organization.count({where:{id:org.id}}),0);return true}
    const response=await admin('organizations/[id]',{method:'DELETE',params:{id:org.id}});assert.equal(response.status,200);assert.equal(response.body.fileCleanup.status,'pending');assert.equal(await db.case.count({where:{id:remote.item.id}}),0)
    const jobs=await db.documentCleanupJob.findMany({where:{organizationId:org.id}})
    assert.equal((await admin.module('src/lib/documentCleanup').processDocumentCleanup(db,jobs.map(x=>x.id))).pending,0)
  })
  await t.test('outbox rights are not broadened; permission refusal preserves parent and files',async()=>{
    const x=await fixture(a.id,{file:true}),before=await snapshot(x),count=effects
    const response=await restricted('cases/[id]',{method:'DELETE',params:{id:x.item.id}});assert.equal(response.status,500);assert.deepEqual(await snapshot(x),before);assert.equal(effects,count)
    await assert.rejects(limited.$queryRawUnsafe('SELECT * FROM "DocumentCleanupJob"'),error=>error.meta?.code==='42501')
  })
  await t.test('single document and comment attachment deletion is atomic and never removes files before commit',async()=>{
    const x=await fixture(a.id,{file:true}),foreign=await fixture(b.id,{file:true}),count=effects,beforeJobs=await db.documentCleanupJob.count()
    for(const kind of ['documents','comments']){
      const path='cases/[id]/'+kind+'/[docId]'
      assert.equal((await admin(path,{method:'DELETE',params:{id:foreign.item.id,docId:String(x.doc.id)}})).status,404)
      assert.equal((await restricted(path,{method:'DELETE',params:{id:x.item.id,docId:String(x.doc.id)}})).status,500)
      assert.equal(await db.caseDocument.count({where:{id:x.doc.id}}),1)
    }
    await db.$executeRawUnsafe(`CREATE FUNCTION public.synthetic_deny_document_delete() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'synthetic late denial' USING ERRCODE='42501'; END $$`)
    await db.$executeRawUnsafe('CREATE TRIGGER synthetic_deny_document_delete BEFORE DELETE ON "CaseDocument" FOR EACH ROW EXECUTE FUNCTION public.synthetic_deny_document_delete()')
    try{for(const kind of ['documents','comments']){
      assert.equal((await admin('cases/[id]/'+kind+'/[docId]',{method:'DELETE',params:{id:x.item.id,docId:String(x.doc.id)}})).status,500)
      assert.equal(await db.caseDocument.count({where:{id:x.doc.id}}),1);assert.equal(await db.documentCleanupJob.count(),beforeJobs);assert.equal(effects,count)
    }}finally{await db.$executeRawUnsafe('DROP TRIGGER synthetic_deny_document_delete ON "CaseDocument"');await db.$executeRawUnsafe('DROP FUNCTION public.synthetic_deny_document_delete()')}
    for(const kind of ['documents','comments']){
      const y=await fixture(a.id,{file:true})
      const response=await admin('cases/[id]/'+kind+'/[docId]',{method:'DELETE',params:{id:y.item.id,docId:String(y.doc.id)}})
      assert.equal(response.status,200);assert.equal(response.body.fileCleanup.status,'pending');assert.equal(await db.caseDocument.count({where:{id:y.doc.id}}),0);assert.equal(effects,count)
      const jobs=await db.documentCleanupJob.findMany({where:{organizationId:a.id,status:'pending'}})
      assert.equal((await admin.module('src/lib/documentCleanup').processDocumentCleanup(db,jobs.map(x=>x.id),async()=>true)).pending,0)
    }
  })
  await t.test('reviewed enqueue-only web RLS and separate cleanup worker succeed without history grants',async()=>{
    workerRole='lh_cleanup_qa_'+randomUUID().replaceAll('-','')
    await db.$executeRawUnsafe(`CREATE ROLE "${workerRole}" LOGIN PASSWORD 'synthetic-only' NOINHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS`)
    await db.$executeRawUnsafe(`GRANT CONNECT ON DATABASE deletion_qa TO "${workerRole}"`)
    await db.$executeRawUnsafe(`GRANT USAGE ON SCHEMA public TO "${workerRole}"`)
    // Exactly the reviewed profile, rendered only with generated safe identifiers.
    const sql=readFileSync(new URL('../scripts/security/cleanup-role-profile.sql',import.meta.url),'utf8')
      .replaceAll(':"runtime_role"','"'+role+'"').replaceAll(':"worker_role"','"'+workerRole+'"')
      .replaceAll(":'runtime_role'","'"+role+"'").replaceAll(":'worker_role'","'"+workerRole+"'")
      .replace(/^\s*--.*$/gm,'')
    for(const statement of sql.split(';').map(x=>x.trim()).filter(Boolean))await db.$executeRawUnsafe(statement)
    const workerUrl=new URL(target);workerUrl.username=workerRole;workerUrl.password='synthetic-only';worker=new PrismaClient({datasourceUrl:workerUrl.href})
    assert.equal((await worker.$queryRaw`SELECT current_user AS role`)[0].role,workerRole)
    const guarded=admin.module('src/lib/documentCleanupWorker')
    // These are column-only grants: checking Case or table ACL alone misses them.
    for(const [grant,revoke] of [
      ['GRANT SELECT(password) ON public."User" TO ','REVOKE SELECT(password) ON public."User" FROM '],
      ['GRANT UPDATE("organizationId") ON public."DocumentCleanupJob" TO ','REVOKE UPDATE("organizationId") ON public."DocumentCleanupJob" FROM '],
      ['GRANT USAGE ON SEQUENCE public."Employee_id_seq" TO ','REVOKE USAGE ON SEQUENCE public."Employee_id_seq" FROM '],
      ['GRANT CREATE ON SCHEMA public TO ','REVOKE CREATE ON SCHEMA public FROM ']
    ]){
      await db.$executeRawUnsafe(grant+'"'+workerRole+'"')
      try{await assert.rejects(guarded.assertCleanupWorker(worker,workerRole),/CLEANUP_WORKER_ROLE_REFUSED/)}
      finally{await db.$executeRawUnsafe(revoke+'"'+workerRole+'"')}
    }
    await guarded.assertCleanupWorker(worker,workerRole)

    await assert.rejects(guarded.assertCleanupWorker(db,workerRole),/CLEANUP_WORKER_ROLE_REFUSED/)
    for(const query of ['SELECT * FROM "Case"','SELECT * FROM "User"','SELECT * FROM "_prisma_migrations"','DELETE FROM "DocumentCleanupJob" WHERE false','INSERT INTO "DocumentCleanupJob" (id) VALUES (\'forbidden\')'])await assert.rejects(worker.$executeRawUnsafe(query),e=>e.meta?.code==='42501')
    await assert.rejects(limited.$queryRawUnsafe('SELECT "encryptedPayload" FROM "DocumentCleanupJob"'),e=>e.meta?.code==='42501')
    await assert.rejects(limited.$executeRawUnsafe('DELETE FROM "StatusHistory" WHERE false'),e=>e.meta?.code==='42501')
    await assert.rejects(limited.$transaction(async tx=>{
      await tx.$queryRaw`SELECT set_config('legalhub.cleanup_organization',${a.id},true)`
      await tx.$executeRaw`INSERT INTO "DocumentCleanupJob" (id,"organizationId","encryptedPayload","updatedAt") VALUES (${randomUUID()},${b.id},'forbidden',now())`
    }),e=>e.meta?.code==='42501')
    const x=await fixture(a.id,{file:true}),count=effects
    const response=await restricted('cases/[id]',{method:'DELETE',params:{id:x.item.id}})
    assert.equal(response.status,200);assert.equal(response.body.fileCleanup.status,'pending');assert.equal(effects,count)
    assert.equal(await db.case.count({where:{id:x.item.id}}),0)
    onRemove=async()=>{assert.equal(await db.case.count({where:{id:x.item.id}}),0);return true}
    const completed=await guarded.runDocumentCleanupBatch(worker,workerRole)
    assert.equal(completed.completed,1);assert.equal(completed.pending,0);assert.equal(effects,count+1)
    const jobs=await worker.documentCleanupJob.findMany({where:{organizationId:a.id,status:'done'}})
    assert.ok(jobs.length);assert.ok(jobs.every(x=>x.encryptedPayload===''))
    await assert.rejects(worker.documentCleanupJob.updateMany({data:{organizationId:b.id}}),e=>e.meta?.code==='42501'||e.code==='P2010'||e.code==='P2004'||/permission denied/i.test(e.message))
    const org=await organization(),y=await fixture(org.id,{file:true})
    const deleted=await restricted('organizations/[id]',{method:'DELETE',params:{id:org.id}})
    assert.equal(deleted.status,200);assert.equal(await db.organization.count({where:{id:org.id}}),0)
    onRemove=async()=>{assert.equal(await db.case.count({where:{id:y.item.id}}),0);return true}
    assert.equal((await guarded.runDocumentCleanupBatch(worker,workerRole)).completed,1)
  })
  await t.test('local worker proves the original store before treating a missing file as success',async()=>{
    const root=await mkdtemp(path.join(tmpdir(),'legalhub-outbox-local-')),storage=randomUUID(),marker=path.join(root,'.legalhub-cleanup-storage-id')
    const previousRoot=process.env.DOCUMENT_CLEANUP_LOCAL_ROOT,previousId=process.env.DOCUMENT_CLEANUP_LOCAL_STORAGE_ID
    process.env.DOCUMENT_CLEANUP_LOCAL_ROOT=root;process.env.DOCUMENT_CLEANUP_LOCAL_STORAGE_ID=storage
    try{
      await mkdir(path.join(root,'uploads'));await writeFile(marker,storage)
      const localFile=path.join(root,'uploads','synthetic.pdf');await writeFile(localFile,'synthetic-only')
      const x=await fixture(a.id,{file:true});await db.caseDocument.update({where:{id:x.doc.id},data:{publicId:'local:uploads/synthetic.pdf',storageProvider:'local'}})
      const response=await restricted('cases/[id]/documents/[docId]',{method:'DELETE',params:{id:x.item.id,docId:String(x.doc.id)}})
      assert.equal(response.status,200);assert.equal(await db.caseDocument.count({where:{id:x.doc.id}}),0)
      const job=await db.documentCleanupJob.findFirstOrThrow({where:{organizationId:a.id,status:'pending'},orderBy:{createdAt:'desc'}})
      await writeFile(marker,'wrong-storage-identity')
      const cleanup=admin.module('src/lib/documentCleanup')
      assert.equal((await cleanup.processDocumentCleanup(worker,[job.id])).completed,0)
      assert.equal(await readFile(localFile,'utf8'),'synthetic-only');assert.equal((await db.documentCleanupJob.findUniqueOrThrow({where:{id:job.id}})).status,'pending')
      await writeFile(marker,storage);await db.documentCleanupJob.update({where:{id:job.id},data:{notBefore:new Date(0)}})
      assert.equal((await cleanup.processDocumentCleanup(worker,[job.id])).completed,1)
      await assert.rejects(readFile(localFile),e=>e.code==='ENOENT')
      // Absent storage proof must refuse BEFORE DB deletion, even for an absent file.
      const y=await fixture(a.id,{file:true});await db.caseDocument.update({where:{id:y.doc.id},data:{publicId:'local:uploads/missing.pdf',storageProvider:'local'}})
      delete process.env.DOCUMENT_CLEANUP_LOCAL_STORAGE_ID
      assert.equal((await restricted('cases/[id]/documents/[docId]',{method:'DELETE',params:{id:y.item.id,docId:String(y.doc.id)}})).status,500)
      assert.equal(await db.caseDocument.count({where:{id:y.doc.id}}),1)
    }finally{
      if(previousRoot===undefined)delete process.env.DOCUMENT_CLEANUP_LOCAL_ROOT;else process.env.DOCUMENT_CLEANUP_LOCAL_ROOT=previousRoot
      if(previousId===undefined)delete process.env.DOCUMENT_CLEANUP_LOCAL_STORAGE_ID;else process.env.DOCUMENT_CLEANUP_LOCAL_STORAGE_ID=previousId
      assert.ok(path.resolve(root).startsWith(path.resolve(tmpdir())+path.sep+'legalhub-outbox-local-'))
      await rm(root,{recursive:true,force:true})
    }
  })
  console.log('ATOMIC_DELETE_QA_COMPLETED real restricted logins; original history cascades; explicit reviewed INSERT-only outbox profile; separate worker; bound local storage; no Production')
})
