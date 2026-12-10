import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, posix, resolve } from 'node:path'
import test from 'node:test'
import { PrismaClient } from '@prisma/client'
import { NextRequest } from 'next/server.js'
import ts from 'typescript'
import { SYSTEM_MOS_CATALOG } from '../../src/lib/mosCatalog.ts'
import { documentNameKey } from '../../src/lib/documentChecklistPolicy.ts'

const url = new URL(process.env.LEAD_ASSIGNMENT_QA_URL ?? 'about:blank')
assert.equal(url.protocol, 'postgresql:')
assert.equal(url.hostname, '127.0.0.1')
assert.ok(url.port && url.port !== '5432')
assert.equal(url.pathname, '/lead_assignment_qa')
assert.equal(url.search + url.hash, '')
const db = new PrismaClient({ datasourceUrl: url.href })
test.after(() => db.$disconnect())
const root = resolve(import.meta.dirname, '..', '..')
const require = createRequire(import.meta.url)

function requestAs(user, database = db) {
  const cache = new Map()
  function load(path) {
    const key = posix.normalize(path).replace(/\.ts$/, '')
    if (key === 'src/lib/prisma') return { prisma: database }
    if (key === 'src/lib/auth') return { getUser: async () => user, getOrganizationId: actor => actor.organizationId }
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
  return async (method, path, body, id) => {
    const endpoint = id ? 'src/app/api/cases/[id]/mos-documents/submit/route'
      : path === '/api/organization-settings' ? 'src/app/api/organization-settings/route'
      : 'src/app/api/mos-document-catalog/route'
    const request = new NextRequest('http://127.0.0.1' + path, body === undefined ? { method } : {
      method, body: JSON.stringify(body), headers: { 'Content-Type': 'application/json' },
    })
    const response = await load(endpoint)[method](request, { params: { id } })
    return { status: response.status, body: await response.json() }
  }
}

test('real PostgreSQL: ordinary settings PATCH preserves a concurrent catalog edit', { timeout: 20_000 }, async () => {
  const org = await db.organization.create({ data: {
    name: 'Synthetic settings QA', slug: 'qa-' + randomUUID(), settings: { unrelated: { keep: true } },
  } })
  const admin = await db.user.create({ data: {
    organizationId: org.id, name: 'Synthetic settings QA', role: 'admin',
    email: randomUUID() + '@example.test', password: 'no-login',
  } })
  const beforeWrite = Promise.withResolvers()
  const resumeWrite = Promise.withResolvers()
  // Pause only the ordinary handler's write; both handlers still query real PostgreSQL.
  const pause = async write => {
    beforeWrite.resolve()
    await resumeWrite.promise
    return write()
  }
  const settingsDb = {
    organization: {
      findUnique: args => db.organization.findUnique(args),
      update: args => pause(() => db.organization.update(args)),
    },
    $queryRaw: (...args) => pause(() => db.$queryRaw(...args)),
  }
  const catalog = requestAs(admin)
  const ordinary = requestAs(admin, settingsDb)('PATCH', '/api/organization-settings', {
    settings: { mosEmailFieldEnabled: true, unrelated: { keep: false } },
  })
  let saved
  const path = '/api/mos-document-catalog?manage=1'
  try {
    await Promise.race([beforeWrite.promise, ordinary.then(() => assert.fail('Settings PATCH finished before its write'))])
    const edit = await catalog('PATCH', path, {
      action: 'edit', id: SYSTEM_MOS_CATALOG[0].id, revision: 0, hidden: true,
      names: { ru: 'RU race QA', uk: 'UK race QA', pl: 'PL race QA' },
    })
    assert.equal(edit.status, 200)
    assert.equal(edit.body.revision, 1)
  } finally {
    resumeWrite.resolve()
    saved = await ordinary
  }
  assert.equal(saved.status, 200)
  assert.equal(saved.body.settings.mosEmailFieldEnabled, true)
  const after = await catalog('GET', path)
  assert.equal(after.status, 200)
  assert.equal(after.body.revision, 1)
  assert.equal(after.body.entries[0].names.pl, 'PL race QA')
  assert.equal(after.body.entries[0].hidden, true)
  const stored = await db.organization.findUniqueOrThrow({ where: { id: org.id } })
  assert.deepEqual(stored.settings.unrelated, { keep: true })
  assert.equal(stored.settings.mosEmailFieldEnabled, true)
})

test('real PostgreSQL: current authority, isolation, JSON-only changes, and unchanged MOS identity', { timeout: 65_000 }, async t => {
  const makeOrg = () => db.organization.create({ data: {
    name: 'Synthetic MOS QA', slug: 'qa-' + randomUUID(), settings: { unrelated: { keep: true } },
  } })
  const [a, b] = await Promise.all([makeOrg(), makeOrg()])
  const makeUser = (organizationId, role) => db.user.create({ data: {
    organizationId, name: 'Synthetic MOS QA', role, email: randomUUID() + '@example.test', password: 'no-login',
  } })
  const [admin, viewer, system, outsider] = await Promise.all([
    makeUser(a.id, 'admin'), makeUser(a.id, 'employee'), makeUser(a.id, 'owner'), makeUser(b.id, 'admin'),
  ])
  const route = '/api/mos-document-catalog'
  const manage = org => route + '?manage=1&organizationId=' + org.id
  const own = requestAs(admin), other = requestAs(outsider), superAdmin = requestAs(system)
  const systemEntry = SYSTEM_MOS_CATALOG[0]
  const rename = hidden => ({ action: 'edit', id: systemEntry.id, names: { ru: 'RU Passport QA', uk: 'UA Passport QA', pl: 'PL Passport QA' }, hidden })
  const must = async (result, code = 200) => { assert.equal((await result).status, code); return (await result).body }
  const patch = (change, revision) => own('PATCH', manage(a), { ...change, revision })

  await t.test('server uses current membership; tenants, employees, demo and stale roles are isolated', async () => {
    assert.equal((await requestAs(null)('GET', route)).status, 401)
    await must(requestAs(viewer)('GET', manage(a)), 403)
    await must(requestAs(viewer)('PATCH', manage(a), { action: 'restore', revision: 0 }), 403)
    await must(own('GET', manage(b)), 403)
    await must(own('PATCH', manage(b), { action: 'restore', revision: 0 }), 403)
    await must(other('GET', route + '?organizationId=' + a.id), 400)
    await must(requestAs({ ...admin, sessionMode: 'conference_demo' })('PATCH', manage(a), { action: 'restore', revision: 0 }), 403)
    assert.equal((await must(superAdmin('GET', manage(b)))).organizationId, b.id)
    const before = await must(superAdmin('GET', manage(b)))
    assert.equal((await must(superAdmin('PATCH', manage(b), { action: 'restore', revision: before.revision }))).organizationId, b.id)
    await db.user.update({ where: { id: admin.id }, data: { role: 'employee' } })
    await must(patch({ action: 'restore' }, 0), 403)
    await db.user.update({ where: { id: admin.id }, data: { role: 'admin' } })
  })

  const customer = await db.client.create({ data: { organizationId: a.id, firstName: 'Synthetic', lastName: 'MOS' } })
  const legacyCase = await db.case.create({ data: { organizationId: a.id, clientId: customer.id } })
  const legacyDate = new Date('2024-06-07T00:00:00Z')
  const task = await db.task.create({ data: {
    organizationId: a.id, title: 'MOS: ' + systemEntry.value, status: 'done', dueDate: legacyDate,
    description: JSON.stringify({ mosDocument: { caseId: legacyCase.id, sentAt: '2024-06-07' } }),
  } })
  const service = await db.service.create({ data: { organizationId: a.id, name: 'Synthetic Service', documentTemplateInitializedAt: legacyDate } })
  const template = await db.serviceDocumentRequirement.create({ data: {
    serviceId: service.id, name: systemEntry.value, nameKey: documentNameKey(systemEntry.value),
  } })
  const initialized = await db.case.create({ data: {
    organizationId: a.id, clientId: customer.id, serviceId: service.id, checklistInitializedAt: legacyDate,
    checklistItems: { create: { templateId: template.id, name: template.name, nameKey: template.nameKey,
      forMos: true, status: 'SUBMITTED_TO_MOS', mosSubmittedAt: legacyDate, receivedAt: legacyDate } },
  }, include: { checklistItems: true } })
  const itemId = initialized.checklistItems[0].id
  const document = await db.caseDocument.create({ data: {
    caseId: initialized.id, checklistItemId: itemId, name: 'Synthetic fixture', fileType: 'pdf', url: '/api/documents/qa/file',
  } })
  const submit = (record, name) => own('POST', '/api/cases/' + record.id + '/mos-documents/submit',
    { submittedAt: '2024-06-08', names: [name] }, record.id)

  await t.test('rename, hide, add, move, restore, and concurrent versions leave data untouched', async () => {
    const renamed = await must(patch(rename(false), 0))
    assert.equal(renamed.entries[0].value, systemEntry.value)
    assert.equal(renamed.entries[0].names.uk, 'UA Passport QA')
    assert.equal((await must(other('GET', route))).entries[0].names.uk, systemEntry.names.uk)
    assert.deepEqual(await must(submit(legacyCase, systemEntry.value)), { created: 0, skipped: 1 })
    await must(submit(legacyCase, 'PL Passport QA'), 400)
    const hidden = await must(patch(rename(true), 1))
    assert.equal(hidden.entries[0].hidden, true)
    await must(submit(legacyCase, systemEntry.value), 400)
    assert.deepEqual(await must(submit(initialized, systemEntry.value)), { created: 0, skipped: 1 })
    const duplicate = { action: 'add', names: { ru: 'QA', uk: 'UA Passport QA', pl: 'QA duplicate' } }
    await must(patch(duplicate, 2), 409)
    const customNames = { ru: 'Форма QA', uk: 'Форма QA', pl: 'Formularz QA' }
    const added = await must(patch({ action: 'add', names: customNames }, 2))
    const custom = added.entries.find(entry => entry.kind === 'custom')
    assert.equal(custom.value, customNames.pl)
    const moved = await must(patch({ action: 'move', id: custom.id, direction: -1 }, 3))
    assert.equal(moved.entries.at(-2).id, custom.id)
    await must(patch({ action: 'restore' }, 3), 409)
    const restored = await must(patch({ action: 'restore' }, 4))
    assert.deepEqual(restored.entries[0], systemEntry)
    assert.equal(restored.entries.at(-1).id, custom.id)
    assert.deepEqual((await db.organization.findUniqueOrThrow({ where: { id: a.id } })).settings.unrelated, { keep: true })
    assert.deepEqual(await db.task.findUniqueOrThrow({ where: { id: task.id } }), task)
    assert.deepEqual(await db.serviceDocumentRequirement.findUniqueOrThrow({ where: { id: template.id } }), template)
    assert.deepEqual(await db.caseChecklistItem.findUniqueOrThrow({ where: { id: initialized.checklistItems[0].id } }), initialized.checklistItems[0])
    assert.deepEqual((await db.caseChecklistItem.findUniqueOrThrow({ where: { id: itemId }, include: { files: true } })).files, [document])
    assert.equal(await db.caseOption.count({ where: { organizationId: a.id } }), 0)
    const parallel = await Promise.all([submit(legacyCase, custom.value), submit(legacyCase, custom.value)])
    assert.deepEqual(parallel.map(result => result.status), [200, 200])
    assert.deepEqual(parallel.map(result => result.body.created).sort(), [0, 1])
  })
})
