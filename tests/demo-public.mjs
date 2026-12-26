// Run against a fresh disposable database before the demo browser test.
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { PrismaClient } from '@prisma/client'
import bcrypt from 'bcryptjs'
import { demoTarget, seedPublicDemo } from '../scripts/demo-public.mjs'

const { url } = demoTarget(process.env.AI_SETTINGS_QA_URL)
for (const bad of [undefined, url + '?host=/tmp', url.replace('127.0.0.1','localhost'),
  url.replace(/:\d+\//,':5432/'), url.replace(/\/\w+_qa$/, '/postgres')]) {
  assert.throws(() => demoTarget(bad), /fixture refused/)
}
const db = new PrismaClient({ datasourceUrl:url, log:[] })
const slug = 'legalhub-public-demo-v1'
const email = 'conference-visitor@example.invalid'
try {
  assert.equal(await db.organization.count({ where:{ slug } }), 0, 'Use a fresh disposable database')
  const other = await db.organization.create({ data:{ name:'Synthetic sibling',slug:randomUUID() } })
  const sibling = await db.user.create({ data:{
    organizationId:other.id, role:'admin', name:'Synthetic sibling', email, password:'!disabled!',
  } })
  // A uniqueness error after the organization insert must roll back the whole seed.
  await assert.rejects(seedPublicDemo(), { code:'P2002' })
  assert.equal(await db.organization.count({ where:{ slug } }),0)
  const foreign = await db.user.update({ where:{ id:sibling.id }, data:{ email:randomUUID()+'@example.invalid' } })
  const [a,b] = await Promise.all([seedPublicDemo(),seedPublicDemo()])
  assert.notEqual(a.created,b.created)
  assert.equal(a.userId,b.userId)
  assert.equal(a.organizationId,b.organizationId)
  assert.notEqual(a.organizationId,other.id)
  assert.notEqual(a.userId,foreign.id)
  const where = { organizationId:a.organizationId }
  const user = await db.user.findFirstOrThrow({ where:{ ...where,id:a.userId } })
  assert.equal(await bcrypt.compare('synthetic-ci-only',user.password),false)
  assert.equal(user.restrictedAccess,true)
  assert.equal(user.role,'employee')
  const employee = await db.employee.findFirstOrThrow({ where:{ ...where,userId:user.id,active:true } })
  const assignment = { ...where, assignedToId:user.id }
  assert.equal(await db.lead.count({ where:{ ...assignment,employeeId:employee.id,phone:null,email:null,source:'manual' } }),3)
  assert.equal(await db.client.count({ where:{ ...assignment,phone:null,email:null } }),3)
  assert.equal(await db.case.count({ where:{ ...assignment,employeeId:employee.id,client:assignment } }),3)
  assert.equal(await db.task.count({ where:assignment }),3)
  assert.equal(await db.payment.count({ where:{ case:where } }),0)
  for (const table of ['notification','pushSubscription','metaLeadAdsBinding','leadMessage','leadChannelRoute']) {
    assert.equal(await db[table].count({ where }),0,table)
  }
  // An altered tenant must never be silently reset or reused.
  await db.employee.update({ where:{ id:employee.id }, data:{ active:false } })
  await assert.rejects(seedPublicDemo(), /fixture refused/)
  assert.equal(await db.employee.count({ where:{ ...where,active:true } }),0)
  await db.employee.update({ where:{ id:employee.id }, data:{ active:true } })
  assert.deepEqual(await seedPublicDemo(), { ...a, created:false })
  assert.deepEqual(await db.user.findFirst({ where:{ id:foreign.id,organizationId:other.id } }),foreign)
  console.log('PUBLIC_DEMO_FIXTURE_PASS rollback concurrency drift scope no-delivery')
} finally {
  await db.$disconnect()
}
