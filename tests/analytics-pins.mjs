import assert from 'node:assert/strict'
import test from 'node:test'
import {randomUUID} from 'node:crypto'
import {PrismaClient} from '@prisma/client'
import {createAnalyticsService} from '../src/lib/analytics/service.ts'
import {PostgresAnalyticsReleaseStore} from '../src/lib/analytics/releaseStore.ts'
import {releaseDigest} from '../src/lib/analytics/releaseIdentity.ts'
const target=new URL(process.env.ANALYTICS_QA_URL||'about:blank'),other=new URL(process.env.ANALYTICS_LEDGER_QA_URL||'about:blank')
for(const u of [target,other]){assert.equal(u.hostname,'127.0.0.1');assert.ok(u.port&&u.port!=='5432');assert.equal(u.search+u.hash,'')}
assert.equal(target.pathname,'/analytics_qa');assert.equal(other.pathname,'/analytics_release_qa')
const db=new PrismaClient({datasourceUrl:target.href}),ledger=new PrismaClient({datasourceUrl:other.href})
test('pinned read path never republishes after missing, changed or restored disclosure history',async()=>{
  const org=await db.organization.create({data:{name:'Synthetic pin',slug:'pin-'+randomUUID()}})
  try{
    const user=await db.user.create({data:{organizationId:org.id,name:'Synthetic',email:randomUUID()+'@example.test',password:'no-login',role:'owner'}}),principal={id:user.id,organizationId:org.id,sessionVersion:0}
    await db.lead.createMany({data:Array.from({length:5},()=>({organizationId:org.id,fullName:'Synthetic',source:'manual',status:'Новый',createdAt:new Date('2026-11-10Z')}))})
    const clock=()=>new Date('2026-12-15T12:00Z'),query={metric:'summary',month:'2026-11'}
    const published=await createAnalyticsService(db,new PostgresAnalyticsReleaseStore(ledger),clock).query(principal,query)
    const [row]=await ledger.$queryRaw`SELECT payload FROM analytics_private."Release" WHERE organization=${org.id} AND month='organization-v2'`
    const digest=releaseDigest(org.id,'organization-v2',row.payload)
    assert.equal(digest,releaseDigest(org.id,'organization-v2',JSON.parse(JSON.stringify(row.payload))))
    const service=createAnalyticsService(db,new PostgresAnalyticsReleaseStore(ledger,{pins:new Map([[org.id,digest]])}),clock)
    await db.lead.create({data:{organizationId:org.id,fullName:'Synthetic',createdAt:new Date('2026-11-10Z')}})
    assert.deepEqual(await service.query(principal,query),published)
    await ledger.$executeRaw`UPDATE analytics_private."Release" SET payload=jsonb_set(payload,'{asOf}','"2026-12-15T12:00:01.000Z"') WHERE organization=${org.id}`
    await assert.rejects(service.query(principal,query),e=>e.code==='APPROVED_RELEASE_MISMATCH')
    await ledger.$executeRaw`DELETE FROM analytics_private."Release" WHERE organization=${org.id}`
    await assert.rejects(service.query(principal,query),e=>e.code==='APPROVED_RELEASE_REQUIRED')
    assert.equal((await ledger.$queryRaw`SELECT count(*)::int AS n FROM analytics_private."Release" WHERE organization=${org.id}`)[0].n,0,'No recomputation after restore/data loss')
  }finally{await ledger.$executeRaw`DELETE FROM analytics_private."Release" WHERE organization=${org.id}`;await db.organization.delete({where:{id:org.id}})}
})
test.after(async()=>{await db.$disconnect();await ledger.$disconnect()})
