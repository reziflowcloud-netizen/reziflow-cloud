import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, posix, resolve } from 'node:path'
import test from 'node:test'
import { PrismaClient } from '@prisma/client'
import { NextRequest } from 'next/server.js'
import ts from 'typescript'
import { matchingLeadListRows } from '../../src/lib/leadListFilters.ts'

// Only the database materialized by the existing disposable QA harness.
const target = new URL(process.env.LEAD_ASSIGNMENT_QA_URL ?? 'about:blank')
assert.equal(target.protocol, 'postgresql:')
assert.equal(target.hostname, '127.0.0.1')
assert.ok(target.port && target.port !== '5432')
assert.equal(target.pathname, '/lead_assignment_qa')
assert.equal(target.search + target.hash, '')
const db = new PrismaClient({ datasourceUrl: target.href, log: [{ emit: 'event', level: 'query' }] })
test.after(() => db.$disconnect())
let queryCount = 0
db.$on('query', () => { queryCount++ }) // never print SQL parameters or connection info

const require = createRequire(import.meta.url)
const root = resolve(import.meta.dirname, '..', '..')
function client(actor) {
  const cache = new Map()
  function load(path) {
    const key = posix.normalize(path).replace(/\.ts$/, '')
    if (key === 'src/lib/prisma') return { prisma: db }
    if (key === 'src/lib/auth') return { getUser: async () => actor, getOrganizationId: user => user.organizationId }
    if (key === 'src/lib/assignmentDelivery') return { dispatchAssignmentPush: async () => {} }
    if (cache.has(key)) return cache.get(key)
    const exports = {}
    cache.set(key, exports)
    const { outputText } = ts.transpileModule(readFileSync(resolve(root, key + '.ts'), 'utf8'), {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
    })
    new Function('require', 'exports', outputText)(id => id.startsWith('@/') ? load('src/' + id.slice(2))
      : id.startsWith('.') ? load(posix.join(dirname(key).replaceAll('\\', '/'), id)) : require(id), exports)
    return exports
  }
  return async (path, body) => {
    const method = body === undefined ? 'GET' : 'POST'
    const request = new NextRequest('http://127.0.0.1/api/' + path,
      method === 'POST' ? { method, body: JSON.stringify(body), headers: { 'Content-Type': 'application/json' } } : {})
    const result = await load('src/app/api/' + path.split('?')[0] + '/route')[method](request)
    return { status: result.status, body: await result.json() }
  }
}

const createOrg = (extra = {}) => db.organization.create({ data: { name: 'Synthetic QA', slug: 'qa-' + randomUUID(), ...extra } })
const createUser = (organizationId, role, restrictedAccess = false) => db.user.create({
  data: { organizationId, role, restrictedAccess, name: 'Synthetic QA', email: randomUUID() + '@example.test', password: 'no-login' },
})
const snap = (records, filters) => ({
  mode: 'snapshot_v2', records: records.map(({ id, updatedAt }) => ({ id, updatedAt })), filters,
})
const start = new Date('2026-03-28T23:00:00Z')
const end = new Date('2026-03-29T22:00:00Z')
const asOf = '2026-03-29T12:00:00.000Z'
const filter = {
  dateField: 'lastContact', datePreset: 'custom', from: '2026-03-29', to: '2026-03-29',
  status: 'Open', source: 'manual', statusReason: '', interest: 'QA service', temperature: '',
  search: 'Bulk QA', quickFilter: 'all', asOf,
}

test('real PostgreSQL: access, immutable selection, stale filters and transactional outcomes', { timeout: 90_000 }, async t => {
  const [a, b] = await Promise.all([
    createOrg({ notificationAutomationEnabled: true, notificationAutomationActivatedAt: new Date(0) }),
    createOrg(),
  ])
  const [admin, restricted, peer, foreign] = await Promise.all([
    createUser(a.id, 'admin'), createUser(a.id, 'employee', true), createUser(a.id, 'employee', true), createUser(b.id, 'admin'),
  ])
  const makeEmployee = (user, active = true) => db.employee.create({ data: {
    organizationId: user.organizationId, userId: user.id, name: 'Synthetic Employee', active,
  } })
  const [employee, otherEmployee, foreignEmployee, inactive] = await Promise.all([
    makeEmployee(restricted), makeEmployee(peer), makeEmployee(foreign),
    db.employee.create({ data: { organizationId: a.id, name: 'Inactive Employee', active: false } }),
  ])
  const [open, closed, caseStatus] = await Promise.all([
    db.leadStatus.create({ data: { organizationId: a.id, name: 'Open' } }),
    db.leadStatus.create({ data: { organizationId: a.id, name: 'Closed' } }),
    db.caseStatus.create({ data: { organizationId: a.id, name: 'QA changed' } }),
  ])
  const makeLead = (data = {}) => db.lead.create({ data: {
    organizationId: a.id, status: open.name, source: 'manual', serviceInterest: 'QA service', fullName: 'Bulk QA', ...data,
  } })
  const asAdmin = client(admin)
  const asRestricted = client(restricted)
  const asForeign = client(foreign)
  const leadBulk = (send, rows, extra = {}) => send('leads/bulk', {
    action: 'change_status', statusId: closed.id, selection: snap(rows), ...extra,
  })
  const caseBulk = (send, rows, extra = {}) => send('cases/bulk', {
    action: 'change_status', statusId: caseStatus.id, selection: snap(rows), ...extra,
  })
  const statusOf = id => db.lead.findUniqueOrThrow({ where: { id }, select: { status: true } }).then(row => row.status)

  await t.test('multiselect snapshot bulk: status/assignment, empty/legacy, responsible recheck and atomic refusals', async () => {
    const multi = { ...filter, dateField:'createdAt', datePreset:'all', from:'', to:'', search:'',
      status:['Open','Closed'],source:['manual','website'],interest:['QA service','Other'],
      temperature:['hot','warm'],responsible:[String(employee.id),String(otherEmployee.id)] }
    const rows = await Promise.all([
      makeLead({employeeId:employee.id,assignedToId:restricted.id,urgency:'hot'}),
      makeLead({employeeId:otherEmployee.id,assignedToId:peer.id,source:'website',urgency:'warm',serviceInterest:'Other'}),
      makeLead({employeeId:employee.id,assignedToId:restricted.id,urgency:'hot'}),
    ])
    // The excluded third row and a later match are never discovered by bulk.
    const confirmed=rows.slice(0,2)
    assert.equal((await leadBulk(asAdmin,confirmed,{selection:snap(confirmed,multi)})).status,200)
    assert.equal(await statusOf(rows[2].id),'Open')
    const refreshed=await db.lead.findMany({where:{id:{in:confirmed.map(row=>row.id)}}})
    const assigned=await leadBulk(asAdmin,refreshed,{action:'assign_employee',employeeId:employee.id,selection:snap(refreshed,multi)})
    assert.equal(assigned.status,200)
    assert.equal((await db.lead.findUnique({where:{id:confirmed[1].id}})).employeeId,employee.id)
    assert.equal((await db.lead.findUnique({where:{id:rows[2].id}})).status,'Open')
    const one=await makeLead({employeeId:employee.id,assignedToId:restricted.id,urgency:'hot'})
    const two=await makeLead({employeeId:employee.id,assignedToId:restricted.id,urgency:'hot'})
    const base=await db.lead.findMany({where:{id:{in:[one.id,two.id]}}})
    const reject=async filters=>{
      const response=await leadBulk(asAdmin,base,{selection:snap(base,filters)})
      assert.ok([400,409].includes(response.status),JSON.stringify(response))
      assert.equal(await statusOf(one.id),'Open'); assert.equal(await statusOf(two.id),'Open')
      assert.equal(await db.leadContactHistory.count({where:{leadId:{in:[one.id,two.id]}}}),0)
    }
    for(const filters of [
      {...multi,responsible:[String(otherEmployee.id)]}, {...multi,source:['website']},
      {...multi,status:[{}]}, {...multi,temperature:['hot','hot']},
      {...multi,responsible:['0']}, {...multi,responsible:['2147483648']},
      {...multi,status:Array.from({length:101},(_,i)=>'s'+i)}, {...multi,interest:['x'.repeat(2001)]},
    ])await reject(filters)
    const foreignRow=await makeLead({organizationId:b.id})
    assert.equal((await leadBulk(asAdmin,[one,foreignRow],{selection:snap([one,foreignRow],multi)})).status,409)
    assert.equal((await leadBulk(asForeign,[one],{selection:snap([one],multi)})).status,409)
    assert.equal((await leadBulk(asRestricted,[one,two],{selection:snap([one,two],multi),staffScope:'mine'})).status,200)
    assert.equal((await leadBulk(asAdmin,base,{selection:snap(base,multi)})).status,409) // stale versions, all or nothing
    const legacy=await makeLead()
    assert.equal((await leadBulk(asAdmin,[legacy],{selection:snap([legacy],{...filter,datePreset:'all',search:''})})).status,200)
    const empty=await makeLead()
    assert.equal((await leadBulk(asAdmin,[empty],{selection:snap([empty],{...multi,status:[],source:[],interest:[],temperature:[],responsible:[]})})).status,200)
  })

  await t.test('Lead list and bulk agree on manual/message/unread and Warsaw boundaries; later matches stay out', async () => {
    const [manual, message, neither, exclusive] = await Promise.all([
      makeLead({ lastContactAt: start }), makeLead(), makeLead(), makeLead({ lastContactAt: start }),
    ])
    const receipt = 1 + ((await db.leadMessage.aggregate({ _max: { liveReceipt: true } }))._max.liveReceipt ?? 0)
    await db.leadMessage.createMany({ data: [
      { organizationId: a.id, leadId: manual.id, text: 'QA', sentAt: new Date(+start - 1), liveReceipt: receipt },
      { organizationId: a.id, leadId: message.id, text: 'QA', sentAt: new Date(+end - 1), liveReceipt: receipt + 1 },
      { organizationId: a.id, leadId: exclusive.id, text: 'QA', sentAt: end, liveReceipt: receipt + 2 },
    ] })
    const actualFilter = { ...filter, quickFilter: 'unread' }
    const list = await asAdmin('leads?view=list')
    assert.equal(list.status, 200)
    const matching = matchingLeadListRows(list.body, actualFilter, ['Open', 'Closed'], new Date(asOf))
    assert.deepEqual(new Set(matching.map(row => row.id)), new Set([manual.id, message.id]))
    assert.equal(list.body.find(row => row.id === message.id).lastInteractionAt, new Date(+end - 1).toISOString())
    const newlyMatching = await makeLead({ lastContactAt: start })
    const response = await leadBulk(asAdmin, [manual], { selection: snap([manual], actualFilter) })
    assert.equal(response.status, 200)
    assert.equal(response.body.updated, 1)
    for (const row of [message, neither, exclusive, newlyMatching]) assert.equal(await statusOf(row.id), open.name)
    await db.leadMessage.create({ data: { organizationId: a.id, leadId: message.id, text: 'QA', sentAt: end } })
    assert.equal((await leadBulk(asAdmin, [message], { selection: snap([message], actualFilter) })).status, 409)
    assert.equal(await statusOf(message.id), open.name)
  })

  await t.test('batch rejects stale version, revoked role and cross-tenant records; no partial history or notification', async () => {
    const [one, stale, notOurs] = await Promise.all([makeLead(), makeLead(), makeLead({ organizationId: b.id })])
    await db.lead.update({ where: { id: stale.id }, data: { notes: 'QA edit', updatedAt: new Date(+stale.updatedAt + 1) } })
    const rejects = [
      [() => leadBulk(asAdmin, [one, stale]), 409],
      [() => leadBulk(asAdmin, [one, notOurs]), 409],
      [() => leadBulk(asForeign, [one]), 409],
      ...[foreignEmployee, inactive].map(target => [() => leadBulk(asAdmin, [one], { action: 'assign_employee', employeeId: target.id }), 400]),
      [() => leadBulk(asRestricted, [one], { action: 'assign_employee', employeeId: employee.id }), 403],
    ]
    for (const [run, status] of rejects) assert.equal((await run()).status, status)
    const countHistory = () => db.leadContactHistory.count({ where: { leadId: { in: [one.id, stale.id, notOurs.id] } } })
    assert.equal(await countHistory(), 0)
    assert.equal(await db.notification.count({ where: { organizationId: a.id } }), 0)
    assert.equal(await statusOf(one.id), open.name)
    const flags = ['NOTIFICATIONS_ENABLED', 'NOTIFICATION_EVENTS_ENABLED']
    const original = flags.map(key => process.env[key])
    try {
      for (const key of flags) process.env[key] = 'true'
      assert.equal((await leadBulk(asAdmin, [one, stale], { action: 'assign_employee', employeeId: employee.id })).status, 409)
      assert.equal(await db.notification.count({ where: { entityId: one.id } }), 0)
      const success = await leadBulk(asAdmin, [one], { action: 'assign_employee', employeeId: employee.id })
      assert.equal(success.status, 200)
      assert.equal(await db.notification.count({ where: { entityId: one.id, userId: restricted.id } }), 1)
    } finally {
      flags.forEach((key, index) => {
        if (original[index] === undefined) delete process.env[key]
        else process.env[key] = original[index]
      })
    }
    const assigned = await db.lead.findUniqueOrThrow({ where: { id: one.id } })
    assert.equal(assigned.assignedToId, restricted.id)
    assert.equal(assigned.employeeId, employee.id)
    assert.equal((await leadBulk(asRestricted, [assigned])).status, 200)
    const current = await db.lead.findUniqueOrThrow({ where: { id: one.id } })
    await db.user.update({ where: { id: restricted.id }, data: { sessionVersion: { increment: 1 } } })
    assert.equal((await leadBulk(asRestricted, [current])).status, 401)
    await db.user.update({ where: { id: restricted.id }, data: { sessionVersion: restricted.sessionVersion } })
  })

  await t.test('duplicate confirmation has one winner and one conflict, with exactly one history entry', async () => {
    const row = await makeLead()
    const outcomes = await Promise.all([leadBulk(asAdmin, [row]), leadBulk(asAdmin, [row])])
    assert.deepEqual(outcomes.map(result => result.status).sort(), [200, 409])
    assert.equal(await db.leadContactHistory.count({ where: { leadId: row.id } }), 1)
  })

  await t.test('restricted Case create, filtered historical fallback, tenant boundary, atomic retirement', async () => {
    const customer = await db.client.create({ data: {
      organizationId: a.id, assignedToId: restricted.id, firstName: 'Synthetic', lastName: 'QA',
    } })
    const makeCase = (data = {}) => db.case.create({ data: {
      organizationId: a.id, clientId: customer.id, status: 'QA current', assignedToId: restricted.id, ...data,
    } })
    const [legacy, other, explicitOther, pending] = await Promise.all([
      makeCase({ personalAppearDate: new Date() }),
      makeCase({ employeeId: employee.id, assignedToId: peer.id }),
      makeCase({ employeeId: otherEmployee.id }),
      makeCase({ employeeId: employee.id, filingDate: start }),
    ])
    const result = await asRestricted('cases', { clientId: customer.id, employeeId: otherEmployee.id, assignedToId: peer.id })
    assert.equal(result.status, 200)
    assert.equal(result.body.assignedToId, restricted.id)
    assert.equal(result.body.employeeId, employee.id)
    const mine = await asRestricted('cases?view=list&staffScope=mine')
    assert.equal(mine.status, 200)
    assert.deepEqual(new Set(mine.body.map(row => row.id)), new Set([legacy.id, pending.id, result.body.id]))
    assert.equal(mine.body.find(row => row.id === legacy.id).filingDate, null)
    assert.equal(mine.body.find(row => row.id === pending.id).filingDate, start.toISOString())
    const byEmployee = await asAdmin('cases?view=list&staffScope=employee:' + employee.id)
    assert.deepEqual(new Set(byEmployee.body.map(row => row.id)), new Set([legacy.id, other.id, pending.id, result.body.id]))
    assert.equal((await asRestricted('cases?view=list&staffScope=employee:' + otherEmployee.id)).status, 403)
    assert.deepEqual((await asForeign('cases?view=list')).body, [])
    const compact = await asRestricted('clients?view=list&compact=1')
    assert.equal(compact.status,200)
    const nested = compact.body.find(c=>c.id===customer.id).cases
    assert.deepEqual(new Set(nested.map(c=>c.id)),new Set([legacy.id,pending.id,result.body.id,explicitOther.id]))
    assert.ok(nested.every(c=>!Object.hasOwn(c,'clientId')))
    assert.deepEqual((await asForeign('clients?view=list&compact=1')).body,[])
    for (const row of [other, explicitOther]) assert.equal((await caseBulk(asRestricted, [legacy, row])).status, 409)
    assert.equal((await caseBulk(asForeign, [legacy])).status, 409)
    assert.equal((await caseBulk(asAdmin, [legacy], { action: 'assign_employee', employeeId: foreignEmployee.id })).status, 400)
    const description = JSON.stringify({ caseImportantDate: { caseId: legacy.id, kind: 'personalAppearDate' } })
    const [generated, malformed, otherTenant] = await Promise.all([
      db.task.create({ data: { organizationId: a.id, title: 'QA reminder', description } }),
      db.task.create({ data: { organizationId: a.id, title: 'QA note', description: description + ' note' } }),
      db.task.create({ data: { organizationId: b.id, title: 'QA reminder', description } }),
    ])
    const confirmed = await caseBulk(asRestricted, [legacy], { selection: snap([legacy], { activeFilter: 'QA current', search: 'Synthetic' }) })
    assert.equal(confirmed.status, 200)
    assert.equal(confirmed.body.updated, 1)
    assert.equal(await db.statusHistory.count({ where: { caseId: legacy.id } }), 1)
    assert.equal(await db.task.count({ where: { id: { in: [generated.id, malformed.id, otherTenant.id] } } }), 2)
    assert.equal(await db.task.findUnique({ where: { id: generated.id } }), null)
  })
})

test('real PostgreSQL: max-size batches do not silently trim or write above cap', { timeout: 90_000 }, async t => {
  const org = await createOrg()
  const admin = await createUser(org.id, 'admin')
  const status = await db.leadStatus.create({ data: { organizationId: org.id, name: 'Changed' } })
  const prefix = 'perf-' + randomUUID()
  for (let offset = 0; offset < 12_000; offset += 1000) {
    await db.lead.createMany({ data: Array.from({ length: 1_000 }, (_, i) => ({
      id: prefix + '-' + String(offset + i).padStart(5, '0'), organizationId: org.id, status: 'Open', source: 'manual',
      fullName: 'Bulk QA', serviceInterest: 'QA service', lastContactAt: start,
    })) })
  }
  const rows = await db.lead.findMany({ where: { organizationId: org.id }, select: { id: true, updatedAt: true },
    orderBy: { id: 'asc' }, take: 1001 })
  const send = client(admin)
  const body = records => ({ action: 'change_status', statusId: status.id, selection: snap(records, { ...filter, status: '' }) })
  assert.equal((await send('leads/bulk', body(rows))).status, 413)
  assert.equal(await db.lead.count({ where: { organizationId: org.id, status: 'Changed' } }), 0)
  const before = queryCount
  const started = performance.now()
  const response = await send('leads/bulk', body(rows.slice(0, 1000)))
  const elapsed = Math.round(performance.now() - started)
  const queries = queryCount - before
  assert.equal(response.status, 200)
  assert.equal(response.body.matched, 1000)
  assert.equal(response.body.updated, 1000)
  assert.ok(queries <= 20, 'bounded SQL round trips')
  assert.ok(elapsed < 15_000, 'sufficient budget on shared CI runners')
  assert.equal(await db.lead.count({ where: { organizationId: org.id, status: 'Changed' } }), 1000)
  assert.equal(await db.leadContactHistory.count({ where: { organizationId: org.id } }), 1000)
  t.diagnostic('Leads: 1000/12000 rows; ' + queries + ' SQL statements; ' + elapsed + ' ms')

  const person = await db.client.create({ data: { organizationId: org.id, firstName: 'Synthetic', lastName: 'QA' } })
  const caseStatus = await db.caseStatus.create({ data: { organizationId: org.id, name: 'Changed' } })
  for (let offset = 0; offset < 12_000; offset += 1000) {
    await db.case.createMany({ data: Array.from({ length: 1_000 }, (_, i) => ({
      id: prefix + '-case-' + String(offset + i).padStart(5, '0'), organizationId: org.id,
      clientId: person.id, status: 'Open',
    })) })
  }
  const cases = await db.case.findMany({ where: { organizationId: org.id }, select: { id: true, updatedAt: true },
    orderBy: { id: 'asc' }, take: 1001 })
  const caseBody = records => ({ action: 'change_status', statusId: caseStatus.id,
    selection: snap(records, { activeFilter: 'Open', search: 'Synthetic' }) })
  assert.equal((await send('cases/bulk', caseBody(cases))).status, 413)
  assert.equal(await db.case.count({ where: { organizationId: org.id, status: 'Changed' } }), 0)
  const beforeCases = queryCount
  const casesStarted = performance.now()
  const caseResponse = await send('cases/bulk', caseBody(cases.slice(0, 1000)))
  const caseElapsed = Math.round(performance.now() - casesStarted)
  const caseQueries = queryCount - beforeCases
  assert.equal(caseResponse.status, 200)
  assert.equal(caseResponse.body.matched, 1000)
  assert.equal(caseResponse.body.updated, 1000)
  assert.ok(caseQueries <= 20, 'bounded SQL round trips')
  assert.ok(caseElapsed < 15_000, 'sufficient budget on shared CI runners')
  assert.equal(await db.case.count({ where: { organizationId: org.id, status: 'Changed' } }), 1000)
  assert.equal(await db.statusHistory.count({ where: { case: { organizationId: org.id } } }), 1000)
  t.diagnostic('Cases: 1000/12000 rows; ' + caseQueries + ' SQL statements; ' + caseElapsed + ' ms')
})
