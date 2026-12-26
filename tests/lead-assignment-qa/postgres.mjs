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
    pay: (method,id,body={},paymentId) => load('src/app/api/cases/[id]/payments/'+(paymentId?'[paymentId]/':'')+'route')[method](
      request(method,body),{params:{id,paymentId}}).then(response),
    importPaid: async paid => {
      const form = new FormData()
      form.append('file',new File(['name;surname;email;paid\nSynthetic;QA;'+randomUUID()+'@example.test;'+paid+'\n'],'sample.csv'))
      form.append('confirm','true')
      return response(await load('src/app/api/import/route').POST(new NextRequest('http://127.0.0.1/api/import',{method:'POST',body:form})))
    },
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

test('Case payments preserve card offsets under concurrency and interruption', { timeout: 60000 }, async t => {
  const org = await db.organization.create({ data:{ name:'Synthetic Payment',slug:randomUUID() } })
  const other = await db.organization.create({ data:{ name:'Synthetic Other',slug:randomUUID() } })
  const makeUser = (role, restrictedAccess=false, organizationId=org.id) => db.user.create({
    data:{ organizationId, role, restrictedAccess, password:'no-login', name:'QA', email:randomUUID()+'@example.test' },
  })
  const admin = await makeUser('admin')
  const ordinary = await makeUser('employee')
  const limited = await makeUser('employee',true)
  const outside = await makeUser('admin',false,other.id)
  const api = routes(db,admin)
  const restricted = routes(db,limited)
  const client = await db.client.create({data:{organizationId:org.id,firstName:'QA',lastName:'Test'}})
  const create = (totalPaid,assignedToId=null) => db.case.create({
    data:{organizationId:org.id,clientId:client.id,totalPaid,assignedToId,totalValue:100},
  })
  const {id} = await create(10.01,limited.id)
  const card = (caseId=id) => db.case.findUniqueOrThrow({where:{id:caseId},include:{payments:{orderBy:{id:'asc'}}}})
  const post = amount => api.pay('POST',id,{amount})
  await t.test('foreign org, reassignment, ordinary and restricted rights, nested payment ID',async()=>{
    assert.equal((await routes(db,outside).pay('POST',id,{amount:1})).status,404)
    const second = await create(0)
    assert.equal((await restricted.pay('POST',second.id,{amount:1})).status,404)
    const made = await routes(db,ordinary).pay('POST',second.id,{amount:0})
    assert.equal(made.status,200)
    for (const verb of ['PATCH','DELETE']) {
      assert.equal((await api.pay(verb,id,{amount:2},made.body.id)).status,404)
      assert.equal((await restricted.pay(verb,second.id,{amount:2},made.body.id)).status,404)
      assert.equal((await routes(db,outside).pay(verb,second.id,{amount:2},made.body.id)).status,404)
    }
    const ok = await restricted.pay('POST',id,{amount:'0,10'})
    assert.equal(ok.status,200)
    assert.equal((await card()).totalPaid,10.11)
    assert.equal((await restricted.pay('PATCH',id,{amount:0.20},ok.body.id)).status,200)
    assert.equal((await card()).totalPaid,10.21)
    await db.case.update({where:{id},data:{assignedToId:null}})
    assert.equal((await restricted.pay('DELETE',id,{},ok.body.id)).status,404)
    assert.equal((await api.pay('DELETE',id,{},ok.body.id)).status,200)
    assert.equal((await card()).totalPaid,10.01)
    for (const amount of ['3xyz','1.005',null,[],1e18]) assert.equal((await post(amount)).status,400)
  })
  await t.test('parallel insert/edit/delete preserve exact grosz and the signed offset',async()=>{
    const check = async () => {
      const row = await card()
      assert.equal(row.totalPaid,(1001+row.payments.reduce((n,p)=>n+Math.round(p.amount*100),0))/100)
      return row
    }
    const made = await Promise.all([0.1,0.2,0.3,1.23,0.01,0.02,0.03,0.04,0.05,0.06,0.07,0.08].map(post))
    assert.ok(made.every(r=>r.status===200))
    const row = await check()
    assert.equal(row.payments.length,12)
    const writes = await Promise.all([
      ...made.slice(0,5).map(r=>api.pay('PATCH',id,{amount:2.55},r.body.id)),
      ...made.slice(5,10).map(r=>api.pay('DELETE',id,{},r.body.id)),
      post(105.55),post(-1.22),
    ])
    assert.ok(writes.every(r=>r.status===200))
    assert.ok((await check()).totalPaid>100)
    const duplicate = await Promise.all([1,2].map(()=>api.pay('DELETE',id,{},made[0].body.id)))
    assert.deepEqual(duplicate.map(r=>r.status).sort(),[200,404])
    assert.equal((await check()).payments.length,8)
    const mismatch=await create(5)
    await db.payment.create({data:{caseId:mismatch.id,amount:9}})
    await api.pay('POST',mismatch.id,{amount:1})
    assert.equal((await card(mismatch.id)).totalPaid,6)
  })
  const plan = async (caseId=id) => db.task.create({data:{organizationId:org.id,title:'Synthetic plan',
    description:JSON.stringify({paymentPlan:{caseId,amount:'1.23'}})}})
  await t.test('transaction abort after journal mutation rolls back row, card and planned task',async()=>{
    const before = await card()
    const task = await plan()
    await db.$executeRawUnsafe(`CREATE FUNCTION refuse_payment() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'injected'; END $$`)
    await db.$executeRawUnsafe(`CREATE TRIGGER refusal BEFORE UPDATE OF "totalPaid" ON "Case" FOR EACH ROW EXECUTE FUNCTION refuse_payment()`)
    try {
      await assert.rejects(post(1.75),/injected/)
      await assert.rejects(api.pay('POST',id,{amount:1.23,planTaskId:task.id}),/injected/)
      for (const verb of ['PATCH','DELETE']) await assert.rejects(api.pay(verb,id,{amount:2},before.payments[0].id),/injected/)
      assert.deepEqual(await card(),before)
      assert.deepEqual(await db.task.findUnique({where:{id:task.id}}),task)
    } finally {
      await db.$executeRawUnsafe('DROP TRIGGER refusal ON "Case"')
      await db.$executeRawUnsafe('DROP FUNCTION refuse_payment()')
    }
    const second = await create(0)
    const once = () => api.pay('POST',id,{amount:1.23,planTaskId:task.id})
    assert.equal((await api.pay('POST',second.id,{amount:1.23,planTaskId:task.id})).status,409)
    const pair = await Promise.all([once(),once()])
    assert.deepEqual(pair.map(r=>r.status).sort(),[200,404])
    assert.equal((await card()).payments.length,before.payments.length+1)
    assert.equal(await db.task.count({where:{id:task.id}}),0)
  })
  await t.test('CSV opening payment is not a dated receipt and survives subsequent changes',async()=>{
    const count = await db.case.count()
    assert.equal((await restricted.importPaid('10.00')).status,403)
    assert.equal((await api.importPaid('1.234')).status,400)
    assert.equal(await db.case.count(),count)
    const receipt = await api.importPaid('1 234,56 PLN')
    assert.equal(receipt.status,200)
    const created = await db.case.findFirstOrThrow({where:{organizationId:org.id,totalPaid:1234.56}})
    assert.equal((await card(created.id)).payments.length,0)
    const a=await api.pay('POST',created.id,{amount:0.01})
    assert.equal((await card(created.id)).totalPaid,1234.57)
    await api.pay('DELETE',created.id,{},a.body.id)
    assert.equal((await card(created.id)).totalPaid,1234.56)
  })
})
