import assert from 'node:assert/strict'
import test from 'node:test'
import { randomUUID } from 'node:crypto'
import { mkdir, writeFile } from 'node:fs/promises'
import { PrismaClient } from '@prisma/client'
import { createAnalyticsService } from '../src/lib/analytics/service.ts'
import { analyticsPeriod, METRICS } from '../src/lib/analytics/policy.ts'
import { PostgresAnalyticsReleaseStore } from '../src/lib/analytics/releaseStore.ts'
import { metricSnapshot } from '../src/lib/analytics/queries.ts'

const url=new URL(process.env.ANALYTICS_QA_URL||'about:blank'),ledgerUrl=new URL(process.env.ANALYTICS_LEDGER_QA_URL||'about:blank')
for(const target of [url,ledgerUrl]){assert.equal(target.hostname,'127.0.0.1');assert.ok(target.port&&target.port!=='5432');assert.equal(target.search+target.hash,'')}
assert.equal(url.pathname,'/analytics_qa');assert.equal(ledgerUrl.pathname,'/analytics_release_qa')
// Fixture writes use a separate engine: delayed query events must never be
// attributed to the read-only service under observation.
const db=new PrismaClient({datasourceUrl:url.href}),observed=new PrismaClient({datasourceUrl:url.href,log:[{emit:'event',level:'query'}]}),ledger=new PrismaClient({datasourceUrl:ledgerUrl.href})
const now=new Date('2026-12-14T12:00Z'),at=new Date('2026-11-10T12:00Z')
const errors=code=>error=>error.code===code
test.after(async()=>{await db.$disconnect();await observed.$disconnect();await ledger.$disconnect()})

test('analytics real PostgreSQL: isolation, definitions, privacy, frozen releases and no CRM writes',async t=>{
  // Synthetic ledger provisioning only. Product code contains no DDL/setup call.
  await ledger.$executeRawUnsafe('CREATE SCHEMA IF NOT EXISTS analytics_private')
  await ledger.$executeRawUnsafe('CREATE TABLE IF NOT EXISTS analytics_private."Release" (organization text NOT NULL,month text NOT NULL,payload jsonb NOT NULL,PRIMARY KEY(organization,month))')
  await ledger.$executeRawUnsafe('CREATE TABLE IF NOT EXISTS analytics_private."Quota" (scope text NOT NULL,minute timestamptz NOT NULL,count int NOT NULL,PRIMARY KEY(scope,minute))')
  const org=()=>db.organization.create({data:{name:'Synthetic analytics',slug:'analytics-'+randomUUID()}})
  const [a,b,small,empty]=await Promise.all([org(),org(),org(),org()])
  const actor=async(organizationId,role='owner',restrictedAccess=false)=>{
    const user=await db.user.create({data:{organizationId,role,restrictedAccess,name:'DO_NOT_RELEASE_PRIVATE_NAME',email:randomUUID()+'@example.test',password:'no-login'}})
    return {id:user.id,organizationId,sessionVersion:0}
  }
  const owner=await actor(a.id),foreign=await actor(b.id,'admin'),minor=await actor(small.id),blank=await actor(empty.id)
  const employee=await actor(a.id,'employee'),restricted=await actor(a.id,'admin',true)
  const clients=[]
  for(let i=0;i<10;i++)clients.push(await db.client.create({data:{organizationId:a.id,firstName:'DO_NOT_RELEASE_PRIVATE_NAME',lastName:'Synthetic',createdAt:at}}))
  const foreignClient=await db.client.create({data:{organizationId:b.id,firstName:'FOREIGN_SECRET',lastName:'Synthetic',createdAt:at}})
  await db.lead.createMany({data:Array.from({length:20},(_,i)=>({organizationId:a.id,createdAt:at,source:i<10?'manual':'website',status:i<10?'Новый':'untrusted PII label',fullName:'DO_NOT_RELEASE_PRIVATE_NAME',phone:'SECRET_PHONE',notes:'INJECT_SQL_DROP_TABLE',convertedClientId:i<5?clients[i].id:null,convertedAt:i<5?at:null}))})
  // Valid converted atomic group=5; complements/source/status groups are >=5.
  await db.lead.createMany({data:Array.from({length:7},()=>({organizationId:b.id,createdAt:at,source:'manual',status:'Новый',fullName:'FOREIGN_SECRET'}))})
  await db.lead.createMany({data:Array.from({length:4},()=>({organizationId:small.id,createdAt:at,source:'manual',status:'Новый'}))})
  // Invalid cross-tenant conversion must not enter either denominator or output.
  await db.lead.create({data:{organizationId:a.id,createdAt:at,convertedClientId:foreignClient.id,convertedAt:at}})
  await db.case.createMany({data:Array.from({length:15},(_,i)=>({organizationId:a.id,clientId:clients[0].id,createdAt:at,status:i>=10?'Архив':'В работе',decisionReceived:i<5,documentsReady:i<5,notes:'CASE_SECRET'}))})
  await db.case.create({data:{organizationId:a.id,clientId:foreignClient.id,createdAt:at}})
  await db.task.createMany({data:Array.from({length:15},(_,i)=>({organizationId:a.id,createdAt:at,status:i>=10?'done':'todo',dueDate:i<5?new Date('2026-11-11Z'):new Date('2027-01-01Z'),title:'TASK_SECRET',description:'PRIVATE_MESSAGE'}))})
  const store=new PostgresAnalyticsReleaseStore(ledger),service=createAnalyticsService(observed,store,()=>now)
  const statements=[];const track=event=>statements.push(event.query)
  observed.$on('query',track)
  const response=await service.query(owner,{month:'2026-11',metric:'summary'})
  assert.deepEqual(response.metrics.leads_created,{state:'value',value:20})
  assert.deepEqual(response.metrics.lead_conversion.value,{converted:5,cohort:20,rate:.25})
  assert.equal(response.metrics.leads_by_source.value.manual,10);assert.equal(response.metrics.leads_by_source.value.website,10)
  assert.equal(response.metrics.leads_by_status.value.other,10)
  assert.equal(response.metrics.clients_created.value,10)
  assert.equal(response.metrics.cases_active.value,10);assert.deepEqual(response.metrics.documents_ready.value,{ready:5,active:10,rate:.5})
  assert.equal(response.metrics.tasks_open.value,10);assert.equal(response.metrics.tasks_overdue.value,5)
  assert.equal(response.from,'2026-10-31T23:00:00.000Z');assert.equal(response.toExclusive,'2026-11-30T23:00:00.000Z')
  assert.ok(statements.some(sql=>/^SELECT\b/i.test(sql)),'Observed actual CRM reads, not an empty query log')
  assert.ok(statements.every(sql=>!/\b(INSERT|UPDATE|DELETE|TRUNCATE|CREATE|ALTER|DROP)\b/i.test(sql)))
  const serialized=JSON.stringify(response)
  for(const secret of ['DO_NOT_RELEASE','SECRET','untrusted','PRIVATE','INJECT',a.id,b.id,String(owner.id)+'@'])assert.ok(!serialized.includes(secret))
  assert.ok(serialized.length<32768)
  assert.equal((await service.catalog(owner)).length,METRICS.length)
  assert.equal((await service.query(foreign,{month:'2026-11',metric:'leads_created'})).metrics.leads_created.value,7)
  assert.deepEqual((await service.query(minor,{month:'2026-11',metric:'summary'})).metrics.leads_created,{state:'suppressed',value:null})
  const zero=await service.query(blank,{month:'2026-11',metric:'summary'})
  assert.deepEqual(zero.metrics.leads_created,{state:'zero',value:0});assert.deepEqual(zero.metrics.lead_conversion,{state:'unavailable',value:null})
  await t.test('forbidden roles, stale sessions, tenant forgery and strict schemas',async()=>{
    for(const principal of [employee,restricted,{...owner,organizationId:b.id},{...owner,sessionVersion:1}]){
      await assert.rejects(service.query(principal,{month:'2026-11',metric:'summary'}),errors('FORBIDDEN'))
      await assert.rejects(service.catalog(principal),errors('FORBIDDEN'))
    }
    for(const input of [{month:'2026-11',metric:'summary',organizationId:b.id},{month:'2026-11',metric:'summary',filter:'PII'},{month:'2026-12',metric:'summary'},{month:'2025-11',metric:'summary'},{month:'2026-11',metric:'sql'},{month:'2026-13',metric:'summary'},null])await assert.rejects(service.query(owner,input),error=>error.status===400)
    await db.user.update({where:{id:owner.id},data:{role:'employee'}})
    await assert.rejects(service.query(owner,{month:'2026-11',metric:'summary'}),errors('FORBIDDEN'))
    await db.user.update({where:{id:owner.id},data:{role:'owner'}})
    await db.organization.update({where:{id:a.id},data:{status:'suspended'}})
    await assert.rejects(service.query(owner,{month:'2026-11',metric:'summary'}),errors('FORBIDDEN'))
    await db.organization.update({where:{id:a.id},data:{status:'active'}})
  })
  await t.test('immutable releases survive new service instances and CRM changes; no metric differencing',async()=>{
    await db.lead.createMany({data:Array.from({length:5},()=>({organizationId:a.id,createdAt:at,status:'Новый',source:'manual'}))})
    const next=createAnalyticsService(db,new PostgresAnalyticsReleaseStore(ledger),()=>new Date('2026-12-15T12:00Z'))
    assert.deepEqual(await next.query(owner,{month:'2026-11',metric:'summary'}),response)
    assert.equal((await next.query(owner,{month:'2026-11',metric:'leads_created'})).metrics.leads_created.value,20)
    const [rows]=await ledger.$queryRaw`SELECT count(*)::int AS n FROM analytics_private."Release" WHERE organization=${a.id} AND month='organization-v2'`
    assert.equal(rows.n,1)
    await assert.rejects(createAnalyticsService(db,new PostgresAnalyticsReleaseStore(db),()=>now).query(owner,{month:'2026-11',metric:'summary'}),errors('SEPARATE_LEDGER_REQUIRED'))
  })
  await t.test('small complements suppress the whole metric family',async()=>{
    const organization=await org(),user=await actor(organization.id)
    await db.lead.createMany({data:Array.from({length:10},(_,i)=>({organizationId:organization.id,createdAt:at,status:i===0?'Первый контакт':'Новый',source:'manual'}))})
    await db.task.createMany({data:Array.from({length:10},(_,i)=>({organizationId:organization.id,createdAt:at,title:'secret',status:'todo',dueDate:i===0?new Date('2027-01-01Z'):at}))})
    const result=await service.query(user,{month:'2026-11',metric:'summary'})
    for(const metric of ['leads_created','leads_by_source','leads_by_status','lead_conversion','tasks_open','tasks_overdue'])assert.equal(result.metrics[metric].state,'suppressed')
  })
  await t.test('Warsaw DST, exclusive end, and database timezone independence',async()=>{
    for(const month of ['2026-03','2026-10']){
      const period=analyticsPeriod({month,metric:'summary'},now)
      assert.equal(period.from.toISOString(),month==='2026-03'?'2026-02-28T23:00:00.000Z':'2026-09-30T22:00:00.000Z')
      assert.equal(period.to.toISOString(),month==='2026-03'?'2026-03-31T22:00:00.000Z':'2026-10-31T23:00:00.000Z')
      await db.lead.createMany({data:Array.from({length:5},()=>({organizationId:empty.id,createdAt:period.from,status:'Новый',source:'manual'}))})
      await db.lead.createMany({data:Array.from({length:5},()=>({organizationId:empty.id,createdAt:period.to,status:'Новый',source:'manual'}))})
      for(const zone of ['UTC','Europe/Warsaw','America/New_York'])await db.$transaction(async tx=>{
        await tx.$queryRaw`SELECT set_config('TimeZone',${zone},true)`
        const result=await metricSnapshot(tx,empty.id,period.from,period.to,now)
        assert.equal(result.metrics.leads_created.value,5)
      })
    }
  })
  await t.test('Meta sources, inventory versus cohort, subtraction guards and no release refresh',async()=>{
    const organization=await org(),user=await actor(organization.id),customer=await db.client.create({data:{organizationId:organization.id,firstName:'Synthetic',lastName:'Only',createdAt:at}})
    for(const source of ['facebook_lead_ads','instagram_lead_ads','meta_lead_ads_unknown'])await db.lead.createMany({data:Array.from({length:5},()=>({organizationId:organization.id,createdAt:at,status:'Новый',source}))})
    for(const createdAt of [at,new Date('2026-10-10Z'),new Date('2025-01-01Z')]){
      await db.case.createMany({data:Array.from({length:5},()=>({organizationId:organization.id,clientId:customer.id,createdAt,status:'В работе',documentsReady:true}))})
      await db.task.createMany({data:Array.from({length:5},()=>({organizationId:organization.id,createdAt,title:'Synthetic',status:'todo',dueDate:at}))})
    }
    const report=await service.query(user,{month:'2026-11',metric:'summary'})
    for(const source of ['facebook_lead_ads','instagram_lead_ads','meta_lead_ads_unknown'])assert.equal(report.metrics.leads_by_source.value[source],5)
    assert.equal(report.metrics.cases_active.value,5);assert.equal(report.metrics.current_cases_active.value,15)
    assert.equal(report.metrics.tasks_overdue.value,5);assert.equal(report.metrics.current_tasks_overdue.value,15)
    assert.match(report.populations.current,/frozen_inventory/)
    await db.task.create({data:{organizationId:organization.id,title:'Later',createdAt:at,status:'todo',dueDate:at}})
    const october=await service.query(user,{month:'2026-10',metric:'summary'})
    assert.equal(october.asOf,report.asOf);assert.equal(october.metrics.current_tasks_overdue.value,15)
    assert.equal(october.metrics.tasks_overdue.value,5)
    await assert.rejects(createAnalyticsService(db,store,()=>new Date('2027-01-10Z')).query(user,{month:'2026-12',metric:'summary'}),errors('RELEASE_PERIOD_UNAVAILABLE'))
    const guarded=await org(),guardUser=await actor(guarded.id)
    for(const [createdAt,n] of [[at,5],[new Date('2026-10-10Z'),1],[new Date('2025-01-01Z'),4]])await db.task.createMany({data:Array.from({length:n},()=>({organizationId:guarded.id,createdAt,status:'todo',dueDate:at,title:'Synthetic'}))})
    for(const month of ['2026-11','2026-10']){
      const result=await service.query(guardUser,{month,metric:'summary'})
      for(const id of ['tasks_open','tasks_overdue','current_tasks_open','current_tasks_overdue'])assert.equal(result.metrics[id].state,'suppressed')
    }
    const legacy=await org(),legacyUser=await actor(legacy.id)
    await ledger.$executeRaw`INSERT INTO analytics_private."Release" (organization,month,payload) VALUES (${legacy.id},'2026-11','{}'::jsonb)`
    await assert.rejects(service.query(legacyUser,{month:'2026-11',metric:'summary'}),errors('PRIVACY_REVIEW_REQUIRED'))
  })
  await t.test('small organization utility: threshold remains five including complements',async()=>{
    for(const [n,split,expected] of [[0,false,'zero'],[1,false,'suppressed'],[4,false,'suppressed'],[5,false,'value'],[5,true,'suppressed'],[10,true,'value']]){
      const organization=await org(),user=await actor(organization.id)
      if(n)await db.lead.createMany({data:Array.from({length:n},(_,i)=>({organizationId:organization.id,createdAt:at,status:'Новый',source:split&&i<n/2?'website':'manual'}))})
      assert.equal((await service.query(user,{month:'2026-11',metric:'summary'})).metrics.leads_created.state,expected)
    }
  })
  await t.test('shared quota and parallel release admission',async()=>{
    const organization=await org(),user=await actor(organization.id)
    const results=await Promise.allSettled(Array.from({length:3},()=>createAnalyticsService(db,new PostgresAnalyticsReleaseStore(ledger),()=>now).query(user,{month:'2026-11',metric:'summary'})))
    assert.ok(results.some(result=>result.status==='fulfilled'))
    const rows=await ledger.$queryRaw`SELECT count(*)::int AS n FROM analytics_private."Release" WHERE organization=${organization.id}`
    assert.equal(rows[0].n,1)
    let admitted=results.filter(result=>result.status==='fulfilled').length
    for(let i=0;i<30;i++){try{await service.query(user,{month:'2026-11',metric:'summary'});admitted++}catch(error){assert.equal(error.code,'RATE_LIMITED')}}
    const actorScope='actor:'+organization.id+':'+user.id
    const buckets=await ledger.$queryRaw`SELECT count FROM analytics_private."Quota" WHERE scope=${actorScope}`
    assert.ok(buckets.every(row=>row.count<=30))
    assert.equal(buckets.reduce((sum,row)=>sum+row.count,0),admitted)
    // Real database minute boundaries may occur during the request loop. Seed
    // only this disposable actor's current/next bucket for deterministic denial.
    await ledger.$executeRaw`INSERT INTO analytics_private."Quota" (scope,minute,count) SELECT ${actorScope},date_trunc('minute',statement_timestamp())+n*interval '1 minute',30 FROM generate_series(0,1) n ON CONFLICT(scope,minute) DO UPDATE SET count=excluded.count`
    await assert.rejects(service.query(user,{month:'2026-11',metric:'summary'}),errors('RATE_LIMITED'))
    const another=await actor(organization.id,'admin')
    await ledger.$executeRaw`INSERT INTO analytics_private."Quota" (scope,minute,count) SELECT ${'org:'+organization.id},date_trunc('minute',statement_timestamp())+n*interval '1 minute',120 FROM generate_series(0,1) n ON CONFLICT(scope,minute) DO UPDATE SET count=excluded.count`
    await assert.rejects(service.query(another,{month:'2026-11',metric:'summary'}),errors('RATE_LIMITED'))
  })
  await mkdir('.qa',{recursive:true});await writeFile('.qa/analytics-response.json',JSON.stringify(response,null,2))
})
