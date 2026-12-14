import assert from 'node:assert/strict'
import test from 'node:test'
import { randomUUID } from 'node:crypto'
import { PrismaClient } from '@prisma/client'

const target=new URL(process.env.ROLE_QA_URL||'about:blank')
assert.equal(target.hostname,'127.0.0.1');assert.ok(target.port&&target.port!=='5432');assert.equal(target.pathname,'/role_qa');assert.equal(target.search+target.hash,'')
assert.match(decodeURIComponent(target.username),/^[A-Za-z0-9_]+$/)
const root=new PrismaClient({datasourceUrl:target.href}),role='lh_app_qa_'+randomUUID().replaceAll('-','')
assert.match(role,/^lh_app_qa_[a-f0-9]{32}$/)
let app
test.after(async()=>{await app?.$disconnect();await root.$executeRawUnsafe(`DROP OWNED BY "${role}"`);await root.$executeRawUnsafe(`DROP ROLE "${role}"`);await root.$disconnect()})
test('disposable PostgreSQL application capability matrix: normal DML and denied administration',async()=>{
  await root.$executeRawUnsafe(`CREATE ROLE "${role}" LOGIN PASSWORD 'synthetic-role-qa-only' NOINHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS`)
  await root.$executeRawUnsafe(`GRANT CONNECT ON DATABASE role_qa TO "${role}"`)
  await root.$executeRawUnsafe(`GRANT USAGE ON SCHEMA public TO "${role}"`)
  // Full-table DML candidate, excluding migration metadata. Append-only audit
  // tables have SELECT/INSERT only. This is a conservative test profile, not a
  // claim that every granted DML operation is needed by every endpoint.
  const tables=await root.$queryRaw`SELECT tablename FROM pg_tables WHERE schemaname='public' AND tablename<>'_prisma_migrations'`
  for(const {tablename} of tables){assert.match(tablename,/^[A-Za-z][A-Za-z0-9_]*$/);const grants=['LeadContactHistory','StatusHistory','CommentRevision'].includes(tablename)?'SELECT,INSERT':'SELECT,INSERT,UPDATE,DELETE';await root.$executeRawUnsafe(`GRANT ${grants} ON TABLE public."${tablename}" TO "${role}"`)}
  await root.$executeRawUnsafe(`GRANT USAGE ON ALL SEQUENCES IN SCHEMA public TO "${role}"`)
  const appUrl=new URL(target);appUrl.username=role;appUrl.password='synthetic-role-qa-only'
  app=new PrismaClient({datasourceUrl:appUrl.href})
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
  ])await assert.rejects(app.$executeRawUnsafe(sql),error=>error.code==='P2010'&&error.meta?.code==='42501')
  assert.equal((await app.lead.findUnique({where:{id:lead.id}})).status,'Changed')
  // New tables get no implicit runtime grant; default privilege policy needs
  // explicit future owner review. Never grant the app ownership or migration DDL.
  await root.$executeRawUnsafe('CREATE TABLE public.role_qa_future (id int)')
  await assert.rejects(app.$queryRawUnsafe('SELECT * FROM public.role_qa_future'),error=>error.code==='P2010'&&error.meta?.code==='42501')
  await root.$executeRawUnsafe('DROP TABLE public.role_qa_future')
  console.log(`ROLE_MATRIX_PASS application_tables=${tables.length}; CRM access predicates still required; no Production`)
})
