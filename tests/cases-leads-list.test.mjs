import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, resolve } from 'node:path'
import test from 'node:test'
import { NextRequest } from 'next/server.js'
import ts from 'typescript'
import { cleanCaseColumns, compareFilingDates, formatFilingDate } from '../src/lib/caseListColumns.ts'
import { latestLeadContactAt, leadPeriodRange, matchingLeadListRows } from '../src/lib/leadListFilters.ts'

const root = resolve(import.meta.dirname, '..')
const require = createRequire(import.meta.url)

function loadWith(overrides) {
  const cache = new Map()
  function load(file) {
    const key = file.replaceAll('\\', '/').replace(/\.ts$/, '')
    if (key in overrides) return overrides[key]
    if (cache.has(key)) return cache.get(key)
    const filename = resolve(root, key + '.ts')
    if (!existsSync(filename)) throw new Error('Unknown synthetic module: ' + key)
    const exports = {}
    cache.set(key, exports)
    const { outputText } = ts.transpileModule(readFileSync(filename, 'utf8'), {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
    })
    new Function('require', 'exports', outputText)(id => id.startsWith('@/')
      ? load('src/' + id.slice(2))
      : id.startsWith('.') ? load(dirname(key) + '/' + id.slice(2)) : require(id), exports)
    return exports
  }
  return load
}

function matches(row, where) {
  return Object.entries(where).every(([key, value]) => {
    if (key === 'AND') return value.every(term => matches(row, term))
    if (key === 'OR') return value.some(term => matches(row, term))
    if (value && 'in' in Object(value)) return value.in.includes(row[key])
    if (value && 'notIn' in Object(value)) return !value.notIn.includes(row[key])
    return row[key] === value
  })
}

const request = (path, body, method = 'POST') => new NextRequest('http://127.0.0.1' + path,
  body ? { method, body: JSON.stringify(body), headers: { 'Content-Type': 'application/json' } } : {})
const at = value => new Date(value)
const now = at('2026-03-29T12:00:00Z')
const localDay = '2026-03-29'
const listFilters = {
  dateField: 'lastContact', datePreset: 'custom', from: localDay, to: localDay,
  source: 'manual', status: 'Open', statusReason: 'Qualified', interest: 'QA service', temperature: 'hot',
  search: 'Synthetic Person', quickFilter: 'unread',
}
const lead = overrides => ({
  id: 'manual', organizationId: 'qa-a', assignedToId: 7, employeeId: 11,
  firstName: 'Synthetic', lastName: 'Person', createdAt: at('2026-02-01Z'),
  lastContactAt: at('2026-03-28T23:00:00Z'), source: 'manual', status: 'Legacy status',
  statusReason: 'Qualified', serviceInterest: ' QA service ', urgency: 'hot', metaUnreadCount: 2,
  ...overrides,
})

test('Warsaw calendar presets use both offsets, inclusive start, exclusive end and open custom bounds', () => {
  const iso = range => [range.start, range.end].map(time => Number.isFinite(time) ? at(time).toISOString() : time)
  assert.deepEqual(iso(leadPeriodRange('today', '', '', now)), ['2026-03-28T23:00:00.000Z', '2026-03-29T22:00:00.000Z'])
  assert.deepEqual(iso(leadPeriodRange('today', '', '', at('2026-10-25T10:00Z'))), ['2026-10-24T22:00:00.000Z', '2026-10-25T23:00:00.000Z'])
  assert.deepEqual(iso(leadPeriodRange('last7', '', '', now)), ['2026-03-22T23:00:00.000Z', '2026-03-29T22:00:00.000Z'])
  assert.deepEqual(iso(leadPeriodRange('last30', '', '', now)), ['2026-02-27T23:00:00.000Z', '2026-03-29T22:00:00.000Z'])
  assert.deepEqual(iso(leadPeriodRange('this_month', '', '', now)), ['2026-02-28T23:00:00.000Z', '2026-03-31T22:00:00.000Z'])
  assert.deepEqual(iso(leadPeriodRange('last_month', '', '', now)), ['2026-01-31T23:00:00.000Z', '2026-02-28T23:00:00.000Z'])
  assert.deepEqual(iso(leadPeriodRange('custom', '', localDay, now)), [-Infinity, '2026-03-29T22:00:00.000Z'])
  assert.deepEqual(iso(leadPeriodRange('custom', localDay, '', now)), ['2026-03-28T23:00:00.000Z', Infinity])
  assert.equal(leadPeriodRange('custom', '2026-02-31', '', now), null)
})

test('effective contact uses the latest manual or message timestamp and excludes missing contacts from bounded periods', () => {
  const rows = [
    lead({}),
    lead({ id: 'message', lastContactAt: null, lastMessageAt: at('2026-03-29T21:59:59.999Z') }),
    lead({ id: 'latest-outside', lastMessageAt: at('2026-03-29T22:00:00Z') }),
    lead({ id: 'none', lastContactAt: null, createdAt: now }),
    lead({ id: 'wrong-interest', serviceInterest: 'Other service' }),
    lead({ id: 'read', metaUnreadCount: 0 }),
  ]
  assert.equal(latestLeadContactAt(rows[2]).toISOString(), '2026-03-29T22:00:00.000Z')
  assert.deepEqual(matchingLeadListRows(rows, listFilters, ['Open'], now).map(row => row.id), ['manual', 'message'])
  assert.deepEqual(matchingLeadListRows(rows, { ...listFilters, dateField: 'createdAt' }, ['Open'], now).map(row => row.id), ['none'])
  assert.deepEqual(matchingLeadListRows(rows, { ...listFilters, datePreset: 'all' }, ['Open'], now).map(row => row.id), ['manual', 'message', 'latest-outside', 'none'])
})

test('bulk route matches the exact filtered snapshot across mixed filters, excludes deselections and fails closed on drift', async () => {
  const rows = [
    lead({}), lead({ id: 'message', lastContactAt: null }), lead({ id: 'none', lastContactAt: null }),
    lead({ id: 'other-employee', assignedToId: 8, employeeId: 12 }),
    lead({ id: 'other-org', organizationId: 'qa-b' }),
  ]
  const messageRows = [
    { leadId: 'message', organizationId: 'qa-a', sentAt: now },
    { leadId: 'none', organizationId: 'qa-b', sentAt: now },
  ]
  const user = { id: 7, role: 'employee', restrictedAccess: true, organizationId: 'qa-a' }
  const writes = []
  const db = {
    user: { findFirst: async () => user },
    employee: { findFirst: async () => ({ id: 11 }) },
    leadStatus: { findMany: async () => [{ name: 'Open' }] },
    leadMessage: { groupBy: async ({ where }) => messageRows.filter(r => matches(r, where)).map(r => ({
      leadId: r.leadId, _max: { sentAt: r.sentAt },
    })) },
    lead: {
      findMany: async ({ where }) => rows.filter(r => matches(r, where)),
      count: async ({ where }) => rows.filter(r => matches(r, where)).length,
      updateMany: async ({ where }) => {
        const ids = rows.filter(r => matches(r, where)).map(r => r.id)
        writes.push(ids)
        return { count: ids.length }
      },
    },
  }
  const load = loadWith({
    'src/lib/prisma': { prisma: db },
    'src/lib/auth': { getUser: async () => user, getOrganizationId: u => u.organizationId },
    'src/lib/metaMessages': { currentMetaUser: async () => user, metaUnreadCounts: async (_user, ids) => new Map(ids.map(id => [id, 1])) },
    'src/lib/notifications': { notificationEventsEnabled: () => false },
    'src/lib/assignmentDelivery': { dispatchAssignmentPush: async () => {} },
  })
  const { POST } = load('src/app/api/leads/bulk/route')
  const action = selection => POST(request('/api/leads/bulk', { action: 'unassign_employee', staffScope: 'mine', selection }))
  const selection = { mode: 'filtered_leads_snapshot', filters: { ...listFilters, asOf: now.toISOString() }, expectedIds: ['manual'], excludedIds: ['message'] }
  assert.equal((await action(selection)).status, 200)
  assert.deepEqual(writes, [['manual']])
  assert.equal((await action({ ...selection, excludedIds: [] })).status, 409)
  assert.equal((await action({ ...selection, expectedIds: undefined })).status, 409)
  assert.equal((await action({ ...selection, mode: 'filtered' })).status, 409)
  assert.equal((await action({ ...selection, filters: { ...selection.filters, dateField: 'unsupported' } })).status, 400)
  assert.equal((await action({ mode: 'ids', ids: ['other-employee', 'other-org'] })).status, 403)
  assert.deepEqual(writes, [['manual']])
})

test('Cases create and list honor the distinct User and Employee links under restricted and admin scopes', async () => {
  const cases = [
    { id: 'legacy', organizationId: 'qa-a', assignedToId: 7, employeeId: null, filingDate: null },
    { id: 'other-owner', organizationId: 'qa-a', assignedToId: 8, employeeId: 11, filingDate: now },
    { id: 'explicit-other-employee', organizationId: 'qa-a', assignedToId: 7, employeeId: 12, filingDate: now },
    { id: 'other-tenant', organizationId: 'qa-b', assignedToId: 7, employeeId: 11, filingDate: null },
  ]
  const users = [
    { id: 7, role: 'employee', restrictedAccess: true, organizationId: 'qa-a' },
    { id: 8, role: 'admin', restrictedAccess: false, organizationId: 'qa-a' },
    { id: 9, role: 'employee', restrictedAccess: true, organizationId: 'qa-a' },
  ]
  const employees = [
    { id: 11, userId: 7, organizationId: 'qa-a', active: true },
    { id: 12, userId: 8, organizationId: 'qa-a', active: true },
    { id: 13, userId: 9, organizationId: 'qa-a', active: false },
    { id: 21, userId: 9, organizationId: 'qa-b', active: true },
  ]
  let user = users[0]
  const db = {
    user: { findFirst: async ({ where }) => users.find(row => matches(row, where)) },
    organization: { findUnique: async () => ({ settings: {} }) },
    employee: { findFirst: async ({ where }) => employees.find(row => matches(row, where)) },
    client: { findFirst: async ({ where }) => matches({ id: 'client', organizationId: 'qa-a', assignedToId: user.id }, where)
      ? { id: 'client' } : null },
    case: { findMany: async ({ where, select }) => {
      assert.equal(select.filingDate, true)
      return cases.filter(c => matches(c, where))
    } },
    statusHistory: { create: async () => {} },
    $transaction: operation => operation(db),
  }
  const load = loadWith({
    'src/lib/prisma': { prisma: db },
    'src/lib/auth': { getUser: async () => user, getOrganizationId: u => u.organizationId },
    'src/lib/billing': { isBillableActiveCaseStatus: () => false },
    'src/lib/documentChecklist': { createCaseWithChecklist: async (_tx, data) => {
      const record = { ...data, id: 'created-' + cases.length, filingDate: null }
      cases.push(record)
      return record
    } },
  })
  const { GET, POST } = load('src/app/api/cases/route')
  const get = scope => GET(request('/api/cases?view=list&staffScope=' + scope))
  const create = async () => {
    const response = await POST(request('/api/cases', { clientId: 'client', employeeId: 12, assignedToId: 8 }))
    assert.equal(response.status, 200)
    return response.json()
  }
  const created = await create()
  assert.equal(created.employeeId, 11)
  assert.equal(created.assignedToId, 7)
  assert.deepEqual((await (await get('mine')).json()).map(row => row.id), ['legacy', created.id])
  assert.equal((await get('employee:12')).status, 403)
  user = users[2]
  const unlinked = await create()
  assert.equal(unlinked.employeeId, null)
  assert.equal(unlinked.assignedToId, 9)
  assert.deepEqual((await (await get('mine')).json()).map(row => row.id), [unlinked.id])
  user = users[1]
  assert.deepEqual((await (await get('employee:11')).json()).map(row => row.id), ['legacy', 'other-owner', created.id])
  assert.equal((await get('employee:21')).status, 404)
  assert.equal((await (await get('all')).json()).some(row => row.id === 'other-tenant'), false)
  const { buildCaseSelectionWhere } = load('src/lib/bulkActions')
  const where = buildCaseSelectionWhere({ mode: 'ids', ids: ['legacy', created.id, 'other-owner', 'other-tenant'] },
    { restricted: true, userId: 7 }, 'qa-a', { kind: 'mine', userId: 7, employeeId: 11, assignedToFallback: false })
  assert.deepEqual(cases.filter(row => matches(row, where)).map(row => row.id), ['legacy', created.id])
})

test('filing dates sort nulls last in both directions and case preferences are allowlisted and authenticated', async () => {
  const dates = ['2026-04-04T00:00:00Z', null, '2026-03-29T00:00:00Z']
  assert.deepEqual(dates.toSorted((a, b) => compareFilingDates(a, b, 'asc')), [dates[2], dates[0], null])
  assert.deepEqual(dates.toSorted((a, b) => compareFilingDates(a, b, 'desc')), [dates[0], dates[2], null])
  assert.equal(formatFilingDate(null, 'ru-RU'), '—')
  assert.match(formatFilingDate(dates[2], 'pl-PL'), /^29/)
  assert.deepEqual(cleanCaseColumns(['selection', 'filingDate', 'unknown', 'filingDate']), ['client', 'filingDate'])
  let preferences = { leadColumns: ['lead', 'status'] }
  let user = { id: 7 }
  const db = { user: {
    findUnique: async ({ where }) => { assert.equal(where.id, 7); return { preferences } },
    update: async ({ where, data }) => { assert.equal(where.id, 7); preferences = data.preferences; return { preferences } },
  } }
  const { GET, PATCH } = loadWith({
    'src/lib/auth': { getUser: async () => user }, 'src/lib/prisma': { prisma: db },
  })('src/app/api/user-preferences/route')
  assert.equal((await PATCH(request('/api/user-preferences', { userId: 8, caseColumns: ['filingDate', 'bogus'] }, 'PATCH'))).status, 200)
  assert.deepEqual(await (await GET()).json(), { leadColumns: ['lead', 'status'], caseColumns: ['client', 'filingDate'] })
  user = null
  assert.equal((await PATCH(request('/api/user-preferences', { caseColumns: [] }, 'PATCH'))).status, 401)
})
