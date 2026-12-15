import assert from 'node:assert/strict'
import test from 'node:test'
import { randomUUID } from 'node:crypto'
import { PrismaClient } from '@prisma/client'
import { spawnSync } from 'node:child_process'
import { routeClient } from './helpers/route-client.mjs'
import { readFileSync } from 'node:fs'
const profile=JSON.parse(readFileSync(new URL('./fixtures/runtime-role-profile.json',import.meta.url),'utf8'))

const target=new URL(process.env.ROLE_QA_URL||'about:blank')
assert.equal(target.hostname,'127.0.0.1');assert.ok(target.port&&target.port!=='5432');assert.equal(target.pathname,'/role_qa');assert.equal(target.search+target.hash,'')
assert.match(decodeURIComponent(target.username),/^[A-Za-z0-9_]+$/)
const root=new PrismaClient({datasourceUrl:target.href}),role='lh_app_qa_'+randomUUID().replaceAll('-','')
assert.match(role,/^lh_app_qa_[a-f0-9]{32}$/)
let app
test.after(async()=>{await app?.$disconnect();for(const name of JSON.parse(readFileSync(new URL('./fixtures/crm-rls-baseline.json',import.meta.url),'utf8')).tables.filter(x=>x!=='_prisma_migrations'))await root.$executeRawUnsafe('DROP POLICY IF EXISTS legalhub_runtime_v1 ON public."'+name+'"');await root.$executeRawUnsafe(`DROP OWNED BY "${role}"`);await root.$executeRawUnsafe(`DROP ROLE "${role}"`);await root.$disconnect()})
test('disposable PostgreSQL application capability matrix: normal DML and denied administration',async t=>{
  await root.$executeRawUnsafe(`CREATE ROLE "${role}" LOGIN PASSWORD 'synthetic-role-qa-only' NOINHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS`)
  await root.$executeRawUnsafe(`GRANT CONNECT ON DATABASE role_qa TO "${role}"`)
  await root.$executeRawUnsafe(`GRANT USAGE ON SCHEMA public TO "${role}"`)
  // Full-table DML candidate, excluding migration metadata. Append-only audit
  // tables have SELECT/INSERT only. This is a conservative test profile, not a
  // claim that every granted DML operation is needed by every endpoint.
  const tables=await root.$queryRaw`SELECT tablename FROM pg_tables WHERE schemaname='public' AND tablename<>'_prisma_migrations'`
  assert.deepEqual(tables.map(row=>row.tablename).sort(),[...profile.crud,...profile.directSelectInsertOnly,...profile.reservedNoAccess].sort(),'Unreviewed table requires matrix review')
  for(const {tablename} of tables){if(profile.reservedNoAccess.includes(tablename))continue;assert.match(tablename,/^[A-Za-z][A-Za-z0-9_]*$/);const grants=profile.directSelectInsertOnly.includes(tablename)?'SELECT,INSERT':'SELECT,INSERT,UPDATE,DELETE';await root.$executeRawUnsafe(`GRANT ${grants} ON TABLE public."${tablename}" TO "${role}"`)}
  await root.$executeRawUnsafe(`GRANT USAGE ON ALL SEQUENCES IN SCHEMA public TO "${role}"`)
  const appUrl=new URL(target);appUrl.username=role;appUrl.password='synthetic-role-qa-only'
  app=new PrismaClient({datasourceUrl:appUrl.href})
  const legacy=JSON.parse(readFileSync(new URL('./fixtures/crm-rls-baseline.json',import.meta.url),'utf8'))
  for(const name of legacy.tables){assert.match(name,/^[A-Za-z_][A-Za-z0-9_]*$/);await root.$executeRawUnsafe('ALTER TABLE public."'+name+'" ENABLE ROW LEVEL SECURITY')}
  await assert.rejects(app.organization.create({data:{name:'Synthetic denied before policy',slug:'denied-'+randomUUID()}}),/row-level security/i)
  const policy=readFileSync(new URL('../scripts/security/crm-runtime-rls-profile.sql',import.meta.url),'utf8').replaceAll(":'runtime_role'","'"+role+"'").replace(/^\s*--.*$/gm,'')
  for(const sql of policy.split(';').map(x=>x.trim()).filter(Boolean))await root.$executeRawUnsafe(sql)
  t.diagnostic('LEGACY_RLS_PROFILE_PASS baseline32 enabled/no-policy reproduced; before-policy write refused; reviewed exact-runtime policies used without new grants or BYPASSRLS')
  const [capability]=await app.$queryRaw`SELECT rolsuper,rolcreatedb,rolcreaterole,rolreplication,rolbypassrls FROM pg_roles WHERE rolname=current_user`
  for(const value of Object.values(capability))assert.equal(value,false)
  const org=await app.organization.create({data:{name:'Synthetic role',slug:'role-'+randomUUID()}})
  const foreign=await app.organization.create({data:{name:'Synthetic foreign',slug:'role-'+randomUUID()}})
  const user=await app.user.create({data:{organizationId:org.id,name:'Synthetic',email:randomUUID()+'@example.test',password:'no-login',role:'owner'}})
  const employee=await app.employee.create({data:{organizationId:org.id,name:'Synthetic',userId:user.id}}) // nextval + RETURNING
  const lead=await app.lead.create({data:{organizationId:org.id,employeeId:employee.id,assignedToId:user.id,fullName:'Synthetic'}})
  await app.lead.create({data:{organizationId:foreign.id,fullName:'Synthetic foreign'}})
  await app.$transaction(async tx=>{
    const [locked]=await tx.$queryRaw`SELECT id FROM "Lead" WHERE id=${lead.id} AND "organizationId"=${org.id} FOR UPDATE`
    assert.equal(locked.id,lead.id)
    await tx.lead.update({where:{id:lead.id},data:{status:'Changed'}})
    await tx.leadContactHistory.create({data:{organizationId:org.id,leadId:lead.id,authorId:user.id,contactAt:new Date(),note:'Synthetic'}})
  })
  assert.equal((await app.lead.findMany({where:{organizationId:org.id}})).length,1)
  // Role separation is not row isolation: application predicates remain mandatory.
  assert.equal((await app.lead.count({where:{organizationId:{in:[org.id,foreign.id]}}})),2)
  for(const sql of [
    'CREATE TABLE public.forbidden_role_qa (id int)',
    'CREATE SCHEMA forbidden_role_qa',
    'ALTER TABLE public."Lead" ADD COLUMN forbidden_role_qa int',
    'TRUNCATE public."Lead"',
    'SELECT * FROM public._prisma_migrations',
    `SET ROLE "${decodeURIComponent(target.username)}"`,
    'CREATE ROLE forbidden_role_qa',
    'UPDATE public."LeadContactHistory" SET note=\'forbidden\'',
    'DELETE FROM public."LeadContactHistory" WHERE false',
    'DELETE FROM public."StatusHistory" WHERE false',
    'DELETE FROM public."CommentRevision" WHERE false',
  ])await assert.rejects(app.$executeRawUnsafe(sql),error=>error.code==='P2010'&&error.meta?.code==='42501')
  assert.equal((await app.lead.findUnique({where:{id:lead.id}})).status,'Changed')
  await t.test('core CRM route handlers execute under the actual restricted login',async()=>{
    process.env.NOTIFICATIONS_ENABLED='true';process.env.NOTIFICATION_EVENTS_ENABLED='true'
    await app.organization.update({where:{id:org.id},data:{notificationAutomationEnabled:true,notificationAutomationActivatedAt:new Date(0)}})
    const send=routeClient(app,user)
    for(const path of ['leads','clients','cases','tasks','notifications']){
      const response=await send(path);assert.equal(response.status,200,path+': '+JSON.stringify(response.body))
    }
    const created=await send('clients',{method:'POST',body:{firstName:'Synthetic',lastName:'Role QA'}})
    assert.equal(created.status,200,JSON.stringify(created.body))
    const task=await send('tasks',{method:'POST',headers:{'X-LegalHub-Create-Request':randomUUID()},body:{title:'Synthetic role task',assignedToId:user.id,dueDate:'2026-12-15'}})
    assert.equal(task.status,200,JSON.stringify(task.body))
    assert.ok(await app.task.count({where:{organizationId:org.id}}))
    const history=await app.leadContactHistory.findMany({where:{organizationId:org.id,leadId:lead.id}});assert.equal(history.length,1)
    const seen=await send('notifications',{method:'PATCH',body:{all:true}});assert.equal(seen.status,200)
    // Parent deletion preserves the established FK-cascade policy; direct history
    // DELETE remains denied. Fileless deletion requires no outbox privileges.
    const linked=await app.case.create({data:{organizationId:org.id,clientId:created.body.id,status:'Synthetic'}})
    await app.statusHistory.create({data:{caseId:linked.id,toStatus:'Synthetic',changedBy:'Synthetic'}})
    await app.payment.create({data:{caseId:linked.id,amount:1}})
    const deleted=await send('clients/[id]',{method:'DELETE',params:{id:created.body.id}})
    assert.equal(deleted.status,200,JSON.stringify(deleted.body))
    assert.equal(await app.statusHistory.count({where:{caseId:linked.id}}),0)
    assert.equal(await app.case.count({where:{id:linked.id}}),0)
    assert.equal(await app.payment.count({where:{caseId:linked.id}}),0)
    await assert.rejects(app.$queryRawUnsafe('SELECT * FROM public."DocumentCleanupJob"'),error=>error.code==='P2010'&&error.meta?.code==='42501')
    t.diagnostic('ATOMIC_DELETE_PASS existing history cascades; no direct history DELETE or blanket outbox grants')
  })
  await t.test('full lead/case endpoint and bulk regressions use restricted PostgreSQL identity',()=>{
    const childEnv={...process.env,LEAD_ASSIGNMENT_QA_URL:appUrl.href,LEAD_ASSIGNMENT_QA_RESTRICTED_ROLE:'1'}
    delete childEnv.NODE_TEST_CONTEXT;delete childEnv.NODE_TEST_REPORTER;delete childEnv.NODE_TEST_REPORTER_DESTINATION
    delete childEnv.NOTIFICATIONS_ENABLED;delete childEnv.NOTIFICATION_EVENTS_ENABLED;delete childEnv.NOTIFICATION_SCHEDULED_EVENTS_ENABLED
    const result=spawnSync(process.execPath,['--test','tests/cases-leads-qa/postgres.mjs'],{encoding:'utf8',timeout:120000,env:childEnv})
    if(result.stdout)process.stdout.write(result.stdout)
    assert.equal(result.status,0,result.stderr)
    assert.match(result.stdout,/real PostgreSQL:/);assert.match(result.stdout,/(?:fail 0|# fail 0)/)
  })
  // New tables get no implicit runtime grant; default privilege policy needs
  // explicit future owner review. Never grant the app ownership or migration DDL.
  await root.$executeRawUnsafe('CREATE TABLE public.role_qa_future (id int)')
  await assert.rejects(app.$queryRawUnsafe('SELECT * FROM public.role_qa_future'),error=>error.code==='P2010'&&error.meta?.code==='42501')
  await root.$executeRawUnsafe('DROP TABLE public.role_qa_future')
  console.log(`ROLE_MATRIX_COMPLETED application_tables=${tables.length}; CRM access predicates still required; no Production`)
})
