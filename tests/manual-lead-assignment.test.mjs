import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, posix, resolve } from 'node:path'
import test from 'node:test'
import { NextRequest } from 'next/server.js'
import ts from 'typescript'

const root = resolve(import.meta.dirname, '..')
const require = createRequire(import.meta.url)
const organizationA = 'synthetic-a'
const organizationB = 'synthetic-b'
const admin = { id: 1, organizationId: organizationA, role: 'admin', restrictedAccess: false }
const own = { id: 2, organizationId: organizationA, role: 'employee', restrictedAccess: true }
const teammate = { id: 3, organizationId: organizationA, role: 'employee', restrictedAccess: true }
const outsider = { id: 4, organizationId: organizationB, role: 'admin', restrictedAccess: false }
const missingId = 999
const employees = [
  { id: 10, organizationId: organizationA, active: true, userId: own.id },
  { id: 11, organizationId: organizationA, active: true, userId: teammate.id },
  { id: 12, organizationId: organizationA, active: true, userId: null },
  { id: 13, organizationId: organizationA, active: false, userId: null },
  { id: 14, organizationId: organizationB, active: true, userId: outsider.id },
]
const invalid = { status: 400, payload: { error: 'Invalid lead assignment' } }
const matches = (row, where) => Object.entries(where).every(([key, value]) => {
  const actual = row[key]
  return value instanceof Date ? actual instanceof Date && +actual === +value : actual === value
})

function fixture() {
  const effects = []
  const users = [admin, own, teammate, outsider]
  const records = [
    { id: 'existing', organizationId: organizationA, assignedToId: own.id, employeeId: 10 },
    { id: 'same-tenant-other-owner', organizationId: organizationA, assignedToId: teammate.id, employeeId: 11 },
    { id: 'other-tenant', organizationId: organizationB, assignedToId: outsider.id, employeeId: 14 },
    { id: 'historical', organizationId: organizationA, assignedToId: null, employeeId: 13 },
  ].map(row => ({
    ...row, fullName: 'Synthetic lead', status: 'Open', updatedAt: new Date('2026-01-01T10:00:00Z'),
  }))
  const relationView = row => ({
    ...row, assignedTo: row.assignedToId ? { id: row.assignedToId, name: 'Synthetic User' } : null,
    phones: [],
  })
  const db = {
    user: { findFirst: async ({ where }) => users.find(row => matches(row, where)) },
    employee: { findFirst: async ({ where }) => employees.find(row => matches(row, where)) },
    leadStatus: { findFirst: async () => ({ name: 'Open' }) },
    lead: {
      findFirst: async ({ where, include }) => {
        const row = records.find(item => matches(item, where))
        return row && include ? relationView(row) : row
      },
      create: async ({ data }) => {
        effects.push('create')
        const row = { ...data, id: 'created-' + records.length, updatedAt: new Date() }
        records.push(row)
        return relationView(row)
      },
      updateMany: async ({ where, data }) => {
        const row = records.find(item => matches(item, where))
        if (!row) return { count: 0 }
        effects.push('update')
        Object.assign(row, data)
        return { count: 1 }
      },
    },
    leadContactHistory: { create: async () => { effects.push('history') } },
    task: { create: async () => { effects.push('task') } },
    $queryRawUnsafe: async () => [], // entityWrite's existing row lock boundary
    $transaction: operation => operation(db),
  }
  let actor = admin
  const overrides = {
    'src/lib/prisma': { prisma: db },
    'src/lib/auth': { getUser: async () => actor, getOrganizationId: user => user.organizationId },
    'src/lib/billing': { assertBillingLimit: async () => { effects.push('billing') } },
    'src/lib/metaMessages': {},
    'src/lib/notifications': { notifyAssignment: async () => { effects.push('notification'); return ['qa-notification'] } },
    'src/lib/assignmentDelivery': { dispatchAssignmentPush: async () => { effects.push('push') } },
  }
  const cache = new Map()
  function load(module) {
    const key = posix.normalize(module).replace(/\.ts$/, '')
    if (Object.hasOwn(overrides, key)) return overrides[key]
    if (cache.has(key)) return cache.get(key)
    const exports = {}
    cache.set(key, exports)
    const filename = resolve(root, key + '.ts')
    const { outputText } = ts.transpileModule(readFileSync(filename, 'utf8'), {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
    })
    new Function('require', 'exports', outputText)(id => id.startsWith('@/')
      ? load('src/' + id.slice(2))
      : id.startsWith('.') ? load(dirname(key).replaceAll('\\', '/') + '/' + id) : require(id), exports)
    return exports
  }
  function request(method, body) {
    return new NextRequest('http://127.0.0.1/api/leads', {
      method, body: JSON.stringify(body),
      headers: { 'Content-Type': 'application/json', 'X-LegalHub-Entity-Write': 'versioned' },
    })
  }
  async function result(response) {
    return { status: response.status, payload: await response.json() }
  }
  return {
    effects, records, as(user) { actor = user },
    async create(body) {
      return result(await load('src/app/api/leads/route').POST(request('POST', { fullName: 'Synthetic lead', ...body })))
    },
    async patch(body, id = 'existing') {
      const expectedUpdatedAt = records.find(row => row.id === id)?.updatedAt
      return result(await load('src/app/api/leads/[id]/route').PATCH(request('PATCH', { expectedUpdatedAt, ...body }), { params: { id } }))
    },
    async legacyPatch(body) {
      const req = new NextRequest('http://127.0.0.1/api/leads/existing', {
        method: 'PATCH', body: JSON.stringify(body), headers: { 'Content-Type': 'application/json' },
      })
      const response = await load('src/app/api/leads/[id]/route').PATCH(req, { params: { id: 'existing' } })
      return { ...await result(response), mode: response.headers.get('X-LegalHub-Write-Mode') }
    },
  }
}

test('authenticated admin can select a same-tenant User with omitted, null or blank Employee', async () => {
  const f = fixture()
  for (const employee of [{}, { employeeId: null }, { employeeId: '' }]) {
    const reply = await f.create({ ...employee, assignedToId: String(own.id) })
    assert.equal(reply.status, 200)
    assert.equal(reply.payload.assignedToId, own.id)
    assert.equal(reply.payload.employeeId, null)
  }
  const reply = await f.create({})
  assert.equal(reply.payload.assignedToId, null)
  assert.equal(reply.payload.employeeId, null)
})

test('POST and PATCH refuse malformed, unavailable and foreign assignment targets with no side effects', async () => {
  const f = fixture()
  const malformedIds = [0, -1, 1.5, 'not-an-id', '1e0', true, {}, [own.id], 2_147_483_648]
  const rejected = [
    ...[missingId, outsider.id, ...malformedIds].map(assignedToId => ({ assignedToId })),
    ...[missingId, 13, 14, ...malformedIds].map(employeeId => ({ employeeId })),
    { employeeId: 10, assignedToId: outsider.id },
    { employeeId: 10, assignedToId: teammate.id },
    { employeeId: 12, assignedToId: own.id },
  ]
  const before = structuredClone(f.records)
  for (const assignment of rejected) {
    const input = { ...assignment, nextContactAt: '2026-12-10T12:00:00Z', customFieldValues: { 1: 'Synthetic' } }
    assert.deepEqual(await f.create(input), invalid)
    assert.deepEqual(await f.patch(input), invalid)
  }
  assert.deepEqual(f.records, before)
  assert.deepEqual(f.effects, [])
})

test('linked Employee derives the User, explicit matching combinations work and unlinked Employee stays unowned', async () => {
  const f = fixture()
  for (const [body, owner] of [
    [{ employeeId: 11 }, teammate.id],
    [{ employeeId: '10', assignedToId: String(own.id) }, own.id],
    [{ employeeId: 12 }, null],
    [{ employeeId: null, assignedToId: own.id }, own.id],
  ]) {
    for (const write of ['create', 'patch']) {
      const reply = await f[write](body)
      assert.equal(reply.status, 200)
      assert.equal(reply.payload.employeeId, body.employeeId == null ? null : Number(body.employeeId))
      assert.equal(reply.payload.assignedToId, owner)
    }
  }
})

test('restricted creation and assignment edits keep self ownership and reject attempts to override it', async () => {
  const f = fixture()
  f.as(own)
  const unassigned = await f.create({ employeeId: '', assignedToId: '' })
  assert.equal(unassigned.status, 200)
  assert.equal(unassigned.payload.assignedToId, own.id)
  assert.equal(unassigned.payload.employeeId, null)
  const edited = await f.patch({ assignedToId: own.id, employeeId: 11 })
  assert.equal(edited.status, 200)
  assert.equal(edited.payload.assignedToId, own.id)
  assert.equal(edited.payload.employeeId, 11)
  f.effects.length = 0
  for (const forbidden of [teammate.id, outsider.id, missingId]) {
    assert.deepEqual(await f.create({ assignedToId: forbidden }), invalid)
    assert.deepEqual(await f.patch({ assignedToId: forbidden }), invalid)
  }
  assert.deepEqual(await f.create({ employeeId: 14 }), invalid)
  assert.deepEqual(await f.patch({ employeeId: 14 }), invalid)
  assert.deepEqual(f.effects, [])
})

test('PATCH still scopes the Lead and retains existing business responsibility on User-only and ordinary edits', async () => {
  const f = fixture()
  f.as(own)
  assert.equal((await f.patch({ assignedToId: own.id }, 'same-tenant-other-owner')).status, 404)
  f.as(admin)
  assert.equal((await f.patch({ assignedToId: admin.id }, 'other-tenant')).status, 404)
  assert.deepEqual(f.effects, [])
  const ownerOnly = await f.patch({ assignedToId: teammate.id })
  assert.equal(ownerOnly.status, 200)
  assert.equal(ownerOnly.payload.assignedToId, teammate.id)
  assert.equal(ownerOnly.payload.employeeId, 10)
  const legacy = await f.patch({ employeeId: 13 }, 'historical')
  assert.equal(legacy.status, 200)
  assert.equal(legacy.payload.employeeId, 13)
  const notesOnly = await f.patch({ notes: 'Synthetic updated' })
  assert.equal(notesOnly.payload.assignedToId, teammate.id)
  assert.equal(notesOnly.payload.employeeId, 10)
})

test('desktop and mobile assignment payloads preserve current and legacy shapes without accepting stale owner pairs', async () => {
  const f = fixture()
  // Current create sends string Employee and a blank User. Autosave sends only dirty fields.
  const created = await f.create({ employeeId: String(employees[1].id), assignedToId: '' })
  assert.equal(created.payload.assignedToId, teammate.id)
  const current = await f.patch({ employeeId: String(employees[1].id) })
  assert.equal(current.status, 200)
  assert.equal(current.payload.assignedToId, teammate.id)
  // Already-open legacy forms may send the full pair with no version field.
  const legacy = await f.legacyPatch({ fullName: 'Synthetic saved', employeeId: '10', assignedToId: '2' })
  assert.equal(legacy.status, 200)
  assert.equal(legacy.mode, 'legacy-manual')
  assert.equal(legacy.payload.assignedToId, own.id)
  const before = structuredClone(f.records)
  f.effects.length = 0
  const stale = await f.legacyPatch({ fullName: 'Synthetic saved', employeeId: '11', assignedToId: '2' })
  assert.equal(stale.status, invalid.status)
  assert.deepEqual(stale.payload, invalid.payload)
  assert.deepEqual(f.records, before)
  assert.deepEqual(f.effects, [])
})
