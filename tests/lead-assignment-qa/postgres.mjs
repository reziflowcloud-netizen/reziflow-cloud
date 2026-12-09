import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, posix, resolve } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import test from 'node:test'
import { PrismaClient } from '@prisma/client'
import { NextRequest } from 'next/server.js'
import ts from 'typescript'

// Use run.mjs to initialize a new empty isolated database. Never fall back to app config.
const target = new URL(process.env.LEAD_ASSIGNMENT_QA_URL ?? 'about:blank')
assert.equal(target.protocol, 'postgresql:')
assert.equal(target.hostname, '127.0.0.1')
assert.ok(target.port && target.port !== '5432')
assert.equal(target.pathname, '/lead_assignment_qa')
assert.equal(target.search, '')

const root = resolve(import.meta.dirname, '..', '..')
const require = createRequire(import.meta.url)
function client(connectionLimit = 6) {
  const url = new URL(target)
  url.searchParams.set('connection_limit', String(connectionLimit))
  url.searchParams.set('pool_timeout', '3')
  return new PrismaClient({ datasourceUrl: url.href })
}

// Actual routes and Prisma, Case checklist, billing, scope and entity-write code.
// Only the authenticated session and external push transport are substituted.
function routes(db, actor) {
  const boundary = {
    'src/lib/prisma': { prisma: db },
    'src/lib/auth': { getUser: async () => actor, getOrganizationId: user => user.organizationId },
    'src/lib/assignmentDelivery': { dispatchAssignmentPush: async () => {} },
  }
  const cache = new Map()
  function load(module) {
    const key = posix.normalize(module).replace(/\.ts$/, '')
    if (Object.hasOwn(boundary, key)) return boundary[key]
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
  const request = (method, body, versioned = false) => new NextRequest('http://127.0.0.1/api/leads', {
    method, body: JSON.stringify(body),
    headers: { 'Content-Type': 'application/json', ...(versioned ? { 'X-LegalHub-Entity-Write': 'versioned' } : {}) },
  })
  async function response(result) {
    return { status: result.status, body: await result.json() }
  }
  return {
    create: body => load('src/app/api/leads/route').POST(request('POST', { fullName: 'Synthetic lead', ...body })).then(response),
    patch: (lead, body) => load('src/app/api/leads/[id]/route').PATCH(
      request('PATCH', { expectedUpdatedAt: lead.updatedAt, ...body }, true), { params: { id: lead.id } },
    ).then(response),
    convert: (lead, body = {}) => load('src/app/api/leads/[id]/convert/route').POST(
      request('POST', body), { params: { id: lead.id } },
    ).then(response),
  }
}

const db = client()
test.after(() => db.$disconnect())
const invalid = { status: 400, body: { error: 'Invalid lead assignment' } }
const notFound = { status: 404, body: { error: 'Not found' } }

test('Lead conversion and assignment against disposable PostgreSQL', { timeout: 90_000 }, async t => {
  const makeOrg = () => db.organization.create({ data: { name: 'Synthetic QA', slug: 'qa-' + randomUUID() } })
  const org = await makeOrg(), other = await makeOrg()
  const makeUser = (organizationId, role, restrictedAccess = false) => db.user.create({
    data: { organizationId, role, restrictedAccess, name: 'Synthetic User', email: randomUUID() + '@example.test', password: 'no-login' },
  })
  const [admin, restricted, outsider] = await Promise.all([
    makeUser(org.id, 'admin'), makeUser(org.id, 'employee', true), makeUser(other.id, 'admin'),
  ])
  const employee = await db.employee.create({ data: { organizationId: org.id, userId: restricted.id, name: 'Synthetic Employee' } })
  const foreignEmployee = await db.employee.create({ data: { organizationId: other.id, userId: outsider.id, name: 'Synthetic Employee' } })
  const makeService = organizationId => db.service.create({
    data: {
      organizationId, name: 'Synthetic Service', documentTemplateInitializedAt: new Date(),
      documentRequirements: { create: { name: 'Synthetic checklist item', nameKey: 'synthetic' } },
    },
  })
  const service = await makeService(org.id), foreignService = await makeService(other.id)
  const makeLead = (assignedToId = null, organizationId = org.id, employeeId = null) =>
    db.lead.create({ data: { organizationId, assignedToId, employeeId, fullName: 'Synthetic Lead', status: 'Open' } })
  const asAdmin = routes(db, admin)
  const ownRoutes = routes(db, restricted)
  const snapshot = () => Promise.all([
    db.client.count(), db.clientPhone.count(), db.case.count(), db.caseChecklistItem.count(), db.statusHistory.count(),
    db.leadContactHistory.count(), db.task.count(), db.notification.count(), db.notificationPushDelivery.count(),
  ])
  const expectUnchanged = async (lead, attempt, expected) => {
    const before = await snapshot()
    assert.deepEqual(await attempt(), expected)
    assert.deepEqual(await snapshot(), before)
    assert.deepEqual(await db.lead.findUniqueOrThrow({ where: { id: lead.id } }), lead)
  }
  const readOwnedRecords = async result => {
    assert.equal(result.status, 200)
    const record = await db.client.findUniqueOrThrow({ where: { id: result.body.clientId } })
    const linkedCase = result.body.caseId ? await db.case.findUniqueOrThrow({
      where: { id: result.body.caseId }, include: { checklistItems: true, statusHistory: true },
    }) : null
    assert.equal(record.organizationId, org.id)
    if (linkedCase) {
      assert.equal(linkedCase.clientId, record.id)
      assert.equal(linkedCase.organizationId, org.id)
    }
    return { record, linkedCase }
  }

  await t.test('same-tenant Client-only conversion and unassigned Lead', async () => {
    for (const owner of [restricted.id, null]) {
      const lead = await makeLead(owner)
      const { record, linkedCase } = await readOwnedRecords(await asAdmin.convert(lead))
      assert.equal(record.assignedToId, owner)
      assert.equal(linkedCase, null)
      assert.equal((await db.lead.findUniqueOrThrow({ where: { id: lead.id } })).convertedClientId, record.id)
    }
  })

  await t.test('same-tenant Client and Case retain independent ownership, checklist and history', async () => {
    const lead = await makeLead(restricted.id, org.id, employee.id)
    const result = await asAdmin.convert(lead, { createCase: true, assignedToId: String(admin.id), serviceId: String(service.id) })
    const { record, linkedCase } = await readOwnedRecords(result)
    assert.equal(record.assignedToId, restricted.id)
    assert.equal(linkedCase.assignedToId, admin.id)
    assert.equal(linkedCase.employeeId, employee.id)
    assert.equal(linkedCase.checklistItems.length, 1)
    assert.equal(linkedCase.statusHistory.length, 1)
    assert.equal(await db.leadContactHistory.count({ where: { leadId: lead.id } }), 2)
  })

  await t.test('historical invalid Client ownership fails closed in all Case variants', async () => {
    const lead = await makeLead(outsider.id)
    for (const body of [{}, { createCase: true }, { createCase: true, assignedToId: admin.id, serviceId: service.id }]) {
      await expectUnchanged(lead, () => asAdmin.convert(lead, body), invalid)
    }
  })

  await t.test('failed Case validation rolls back provisional Client, phones and all dependent records', async () => {
    const lead = await makeLead(restricted.id)
    const ownedByForeignEmployee = await makeLead(restricted.id, org.id, foreignEmployee.id)
    for (const [source, body, error] of [
      [lead, { assignedToId: outsider.id }, 'Responsible user not found'],
      [lead, { serviceId: foreignService.id }, 'Service not found'],
      [ownedByForeignEmployee, { serviceId: service.id }, 'Employee not found'],
    ]) {
      await expectUnchanged(source, () => asAdmin.convert(source, { createCase: true, phone: '+48000000000', ...body }),
        { status: 404, body: { error } })
    }
  })

  await t.test('restricted conversion preserves self ownership and denies out-of-scope Leads', async () => {
    for (const actor of [asAdmin, ownRoutes]) {
      const foreign = await makeLead(outsider.id, other.id)
      await expectUnchanged(foreign, () => actor.convert(foreign, { createCase: true }), notFound)
    }
    const notMine = await makeLead(admin.id)
    await expectUnchanged(notMine, () => ownRoutes.convert(notMine), notFound)
    const owned = await makeLead(restricted.id, org.id, employee.id)
    const { record, linkedCase } = await readOwnedRecords(
      await ownRoutes.convert(owned, { createCase: true, assignedToId: String(admin.id), serviceId: service.id }),
    )
    assert.equal(record.assignedToId, restricted.id)
    assert.equal(linkedCase.assignedToId, restricted.id)
  })

  await t.test('concurrent duplicate conversions commit one Client, Case and history', async () => {
    const lead = await makeLead(admin.id)
    const before = await snapshot()
    const replies = await Promise.all(Array.from({ length: 4 }, () =>
      asAdmin.convert(lead, { createCase: true, serviceId: service.id })))
    assert.deepEqual(replies.map(result => result.status).sort(), [200, 409, 409, 409])
    const { record } = await readOwnedRecords(replies.find(result => result.status === 200))
    for (const reply of replies.filter(result => result.status === 409)) assert.equal(reply.body.clientId, record.id)
    const after = await snapshot()
    assert.deepEqual(after.map((count, i) => count - before[i]), [1, 0, 1, 1, 1, 2, 0, 0, 0])
    const converted = await db.lead.findUniqueOrThrow({ where: { id: lead.id } })
    assert.ok(converted.updatedAt > lead.updatedAt)
    assert.deepEqual(await asAdmin.patch(lead, { assignedToId: restricted.id }), { status: 409, body: { error: 'Record changed' } })
  })

  // Hold a real PATCH transaction after the write; observe that the conversion
  // blocks on that PostgreSQL backend before permitting the reassignment to commit.
  async function convertWhileReassigning(lead, conversionActor, newOwner) {
    const hold = Promise.withResolvers()
    const prepared = Promise.withResolvers()
    const gated = new Proxy(db, { get(object, property) {
      if (property === '$transaction') return (work, options) => object.$transaction(async tx => {
        const result = await work(tx)
        const [{ pid }] = await tx.$queryRaw`SELECT pg_backend_pid() AS pid`
        prepared.resolve(pid)
        await hold.promise
        return result
      }, options)
      return Reflect.get(object, property, object)
    } })
    const patch = routes(gated, admin).patch(lead, { assignedToId: newOwner })
    // Settle all operations before letting the suite leave the test.
    const earlyPatch = patch.then(() => { throw new Error('Reassignment did not reach transaction gate') })
    let conversion, observed = false
    try {
      const pid = await Promise.race([prepared.promise, earlyPatch])
      conversion = conversionActor.convert(lead)
      for (let attempt = 0; attempt < 75; attempt++) {
        const [{ blocked }] = await db.$queryRaw`
          SELECT EXISTS (
            SELECT 1 FROM pg_stat_activity WHERE ${pid} = ANY(pg_blocking_pids(pid))
          ) AS blocked
        `
        if (blocked) { observed = true; break }
        await delay(50)
      }
    } finally {
      hold.resolve()
      await Promise.allSettled([patch, ...(conversion ? [conversion] : [])])
    }
    assert.ok(observed, 'PostgreSQL must observe the conversion waiting on PATCH')
    assert.equal((await patch).status, 200)
    return conversion
  }
  await t.test('conversion waits for reassignment and copies the fresh in-tenant owner', async () => {
    const lead = await makeLead(admin.id)
    const { record } = await readOwnedRecords(await convertWhileReassigning(lead, asAdmin, restricted.id))
    assert.equal(record.assignedToId, restricted.id)
  })
  await t.test('conversion rechecks restricted access when reassignment wins the lock', async () => {
    const lead = await makeLead(restricted.id)
    const before = await snapshot()
    assert.deepEqual(await convertWhileReassigning(lead, ownRoutes, admin.id), notFound)
    const after = await snapshot()
    // The successful PATCH adds its normal assignment history; conversion adds nothing.
    assert.deepEqual(after.map((count, i) => count - before[i]), [0, 0, 0, 0, 0, 1, 0, 0, 0])
    const updated = await db.lead.findUniqueOrThrow({ where: { id: lead.id } })
    assert.equal(updated.assignedToId, admin.id)
    assert.equal(updated.convertedClientId, null)
  })

  await t.test('real POST/PATCH remain tenant-scoped with zero rejected writes', async () => {
    const lead = await makeLead(admin.id)
    const count = await db.lead.count()
    await expectUnchanged(lead, () => asAdmin.create({ assignedToId: outsider.id, nextContactAt: '2027-01-01' }), invalid)
    await expectUnchanged(lead, () => asAdmin.patch(lead, { employeeId: foreignEmployee.id }), invalid)
    assert.equal(await db.lead.count(), count)
  })

  await t.test('one-connection pool handles real POST billing and both conversion checks, and enforces limits', async () => {
    const one = client(1), single = routes(one, admin)
    try {
      const creation = await single.create({ employeeId: String(employee.id), assignedToId: '' })
      assert.equal(creation.status, 200)
      const { linkedCase } = await readOwnedRecords(await single.convert(creation.body, { createCase: true, serviceId: service.id }))
      assert.equal(linkedCase.assignedToId, restricted.id)

      const existing = await makeLead(admin.id)
      const counts = await snapshot()
      const leads = await db.lead.count()
      await db.organization.update({ where: { id: org.id }, data: { settings: { billingLimits: { cases: 1 } } } })
      const activeCaseLimit = await single.convert(existing, { createCase: true, serviceId: service.id })
      assert.equal(activeCaseLimit.status, 402)
      assert.equal(activeCaseLimit.body.metric, 'cases')
      await db.organization.update({ where: { id: org.id }, data: { settings: { billingLimits: { clients: 1, leads: 1 } } } })
      for (const [reply, metric] of [[await single.create({}), 'leads'], [await single.convert(existing), 'clients']]) {
        assert.equal(reply.status, 402)
        assert.equal(reply.body.metric, metric)
      }
      assert.equal(await db.lead.count(), leads)
      assert.deepEqual(await snapshot(), counts)
    } finally {
      await one.$disconnect()
    }
  })
})
