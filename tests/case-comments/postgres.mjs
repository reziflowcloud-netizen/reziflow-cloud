import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, posix, resolve } from 'node:path'
import test from 'node:test'
import { PrismaClient } from '@prisma/client'
import { NextRequest } from 'next/server.js'
import ts from 'typescript'

// Reuse the guarded, empty, local PostgreSQL service initialized by the Lead QA harness.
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

function requestAs(user) {
  const cache = new Map()
  function load(path) {
    const key = posix.normalize(path).replace(/\.ts$/, '')
    if (key === 'src/lib/prisma') return { prisma: db }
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
  return async (method, id, body, docId) => {
    const suffix = method === 'GET' ? '' : docId ? '/comments/[docId]' : '/comments'
    const path = '/api/cases/' + id + (method === 'GET' ? '' : '/comments' + (docId ? '/' + docId : ''))
    const request = new NextRequest('http://127.0.0.1' + path, body === undefined ? { method } : {
      method, body: JSON.stringify(body), headers: { 'Content-Type': 'application/json' },
    })
    const response = await load('src/app/api/cases/[id]' + suffix + '/route')[method](request, { params: { id, docId } })
    return { status: response.status, body: await response.json() }
  }
}

test('additive migration preserves legacy comments and supports the old INSERT shape', async () => {
  const sql = readFileSync(resolve(root, 'prisma/migrations/20261210090000_case_comment_revisions/migration.sql'), 'utf8')
  await db.$transaction(async tx => {
    await tx.$executeRaw`CREATE SCHEMA case_comment_migration_qa`
    await tx.$executeRaw`SET LOCAL search_path TO case_comment_migration_qa`
    await tx.$executeRaw`CREATE TABLE "User" (id INTEGER PRIMARY KEY)`
    await tx.$executeRaw`CREATE TABLE "Comment" (
      id TEXT PRIMARY KEY, "caseId" TEXT NOT NULL, text TEXT NOT NULL, author TEXT NOT NULL,
      "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
    )`
    await tx.$executeRaw`INSERT INTO "Comment" VALUES ('legacy','case','original','Display Name','2000-01-02T03:04:05')`
    const statements = sql.split(';').map(part => part.trim()).filter(Boolean)
    assert.equal(statements.shift(), 'BEGIN')
    assert.equal(statements.pop(), 'COMMIT')
    // The test transaction provides the migration's outer BEGIN / COMMIT.
    for (const statement of statements) await tx.$executeRawUnsafe(statement)
    const [legacy] = await tx.$queryRaw`SELECT * FROM "Comment" WHERE id='legacy'`
    assert.deepEqual(legacy, { id: 'legacy', caseId: 'case', text: 'original', author: 'Display Name',
      createdAt: new Date('2000-01-02T03:04:05Z'), version: 0, authorId: null })
    await tx.$executeRaw`INSERT INTO "Comment"(id,"caseId",text,author) VALUES ('old-app','case','original','Legacy writer')`
    const [old] = await tx.$queryRaw`SELECT "authorId",version FROM "Comment" WHERE id='old-app'`
    assert.deepEqual(old, { authorId: null, version: 0 })
    await tx.$executeRaw`DROP SCHEMA case_comment_migration_qa CASCADE`
  })
})

test('real PostgreSQL comment edit: authorship, tenant permissions, history, and stale writers', { timeout: 45_000 }, async t => {
  const makeOrg = () => db.organization.create({ data: { name: 'Comment QA', slug: 'qa-' + randomUUID() } })
  const [a, b] = await Promise.all([makeOrg(), makeOrg()])
  const makeUser = (organizationId, role, restrictedAccess = false, name = 'Shared Label') => db.user.create({
    data: { organizationId, role, restrictedAccess, name, email: randomUUID() + '@example.test', password: 'no-login' },
  })
  const [author, peer, admin, foreign, restricted] = await Promise.all([
    makeUser(a.id, 'employee'), makeUser(a.id, 'employee'), makeUser(a.id, 'admin', false, 'QA Admin'),
    makeUser(b.id, 'admin'), makeUser(a.id, 'employee', true, 'QA Restricted'),
  ])
  const makeCase = async (organizationId, assignedToId = null) => {
    const client = await db.client.create({ data: { organizationId, firstName: 'Synthetic', lastName: 'Case' } })
    return db.case.create({ data: { organizationId, clientId: client.id, assignedToId } })
  }
  const [record, sibling, own] = await Promise.all([makeCase(a.id), makeCase(a.id), makeCase(a.id, restricted.id)])
  const asAuthor = requestAs(author), asAdmin = requestAs(admin)
  const create = (request, parent, text = 'Original') => request('POST', parent.id, { text, authorId: admin.id, author: 'Ignored' })
  const edit = (request, parent, comment, text, version = comment.version) => request('PATCH', parent.id, {
    text, version, editorId: foreign.id, editedAt: 'Ignored', authorId: admin.id,
  }, comment.id)

  await t.test('new comments capture User ID, original attribution and version; authorization runs before editing', async () => {
    const added = await create(asAuthor, record)
    assert.equal(added.status, 200)
    assert.equal(added.body.author, author.name)
    assert.equal(added.body.version, 0)
    assert.equal(added.body.canEdit, true)
    assert.equal((await db.comment.findUniqueOrThrow({ where: { id: added.body.id } })).authorId, author.id)
    for (const [request, expected] of [[requestAs(null), 401], [requestAs(peer), 403], [requestAs(foreign), 404], [requestAs(restricted), 404]]) {
      assert.equal((await edit(request, record, added.body, 'No write')).status, expected)
    }
    assert.equal((await edit(asAdmin, sibling, added.body, 'Wrong parent')).status, 404)
    assert.equal((await db.commentRevision.count({ where: { commentId: added.body.id } })), 0)
    assert.equal((await db.comment.findUniqueOrThrow({ where: { id: added.body.id } })).text, 'Original')
  })

  await t.test('author then administrator edits preserve complete history, original label/date and local permissions', async () => {
    const { body: initial } = await create(asAuthor, record)
    assert.equal((await asAuthor('PATCH', record.id, { text: 'Missing version' }, initial.id)).status, 428)
    assert.equal((await edit(asAuthor, record, initial, ' ', 0)).status, 400)
    assert.equal((await edit(asAuthor, record, initial, 'Invalid version', -1)).status, 400)
    assert.equal((await edit(asAuthor, record, initial, 'x'.repeat(10_001))).status, 400)
    assert.equal((await edit(asAuthor, record, initial, 'x'.repeat(70_000))).status, 413)
    assert.equal((await edit(asAuthor, record, initial, 'Original')).body.version, 0)
    const first = await edit(asAuthor, record, initial, 'First edit')
    assert.equal(first.status, 200)
    assert.equal(first.body.version, 1)
    const second = await edit(asAdmin, record, first.body, 'Second edit')
    assert.equal(second.status, 200)
    assert.equal(second.body.version, 2)
    assert.equal(second.body.author, initial.author)
    assert.equal(second.body.createdAt, initial.createdAt)
    assert.equal(second.body.editedBy, admin.name)
    assert.ok(new Date(second.body.editedAt) >= new Date(first.body.editedAt))
    const history = await db.commentRevision.findMany({ where: { commentId: initial.id }, orderBy: { version: 'asc' } })
    assert.deepEqual(history.map(revision => [revision.version, revision.previousText, revision.editorId, revision.editorName]),
      [[1, 'Original', author.id, author.name], [2, 'First edit', admin.id, admin.name]])
    const read = await requestAs(peer)('GET', record.id)
    assert.equal(read.status, 200)
    const visible = read.body.comments.find(comment => comment.id === initial.id)
    assert.deepEqual(visible, { ...second.body, canEdit: false })
    assert.equal((await requestAs(foreign)('GET', record.id)).status, 404)
    // Access checks use the current membership, not role claims saved at login.
    await db.user.update({ where: { id: admin.id }, data: { role: 'employee' } })
    assert.equal((await edit(asAdmin, record, second.body, 'Role revoked')).status, 403)
    await db.user.update({ where: { id: admin.id }, data: { role: 'admin' } })
  })

  await t.test('legacy display name is not proof; a restricted author loses access when the Case is reassigned', async () => {
    const legacy = await db.comment.create({ data: { caseId: record.id, text: 'Legacy', author: author.name } })
    assert.equal((await edit(asAuthor, record, legacy, 'Do not infer ownership')).status, 403)
    assert.equal((await edit(asAdmin, record, legacy, 'Legacy edited')).status, 200)
    const asRestricted = requestAs(restricted)
    const added = await create(asRestricted, own)
    assert.equal(added.status, 200)
    const changed = await edit(asRestricted, own, added.body, 'Own Case edit')
    assert.equal(changed.status, 200)
    await db.case.update({ where: { id: own.id }, data: { assignedToId: peer.id } })
    assert.equal((await edit(asRestricted, own, changed.body, 'Access removed')).status, 404)
    assert.equal((await create(asRestricted, own)).status, 404)
  })

  await t.test('parallel editors produce one 200, one 409 with current text and exactly one revision', async () => {
    const { body: initial } = await create(asAuthor, record)
    const results = await Promise.all([
      edit(asAuthor, record, initial, 'Author draft'), edit(asAdmin, record, initial, 'Admin draft'),
    ])
    assert.deepEqual(results.map(result => result.status).sort(), [200, 409])
    const winner = results.find(result => result.status === 200).body
    const loser = results.find(result => result.status === 409).body
    assert.deepEqual(loser, { error: 'conflict', comment: winner })
    assert.equal(await db.commentRevision.count({ where: { commentId: initial.id } }), 1)
    assert.equal((await db.comment.findUniqueOrThrow({ where: { id: initial.id } })).text, winner.text)
    await db.comment.delete({ where: { id: initial.id } })
    assert.equal(await db.commentRevision.count({ where: { commentId: initial.id } }), 0)
  })

  await t.test('failed revision write rolls the text and version back together', async () => {
    const rejectedEditor = await makeUser(a.id, 'admin', false, 'QA Reject Revision')
    const { body: initial } = await create(asAuthor, record)
    await db.$executeRaw`ALTER TABLE "CommentRevision" ADD CONSTRAINT "qa_revision_refusal"
      CHECK ("editorName" <> 'QA Reject Revision')`
    try {
      const failed = await edit(requestAs(rejectedEditor), record, initial, 'Not committed')
      assert.deepEqual(failed, { status: 500, body: { error: 'comment_save_failed' } })
      const current = await db.comment.findUniqueOrThrow({ where: { id: initial.id } })
      assert.equal(current.text, initial.text)
      assert.equal(current.version, initial.version)
      assert.equal(await db.commentRevision.count({ where: { commentId: initial.id } }), 0)
    } finally {
      await db.$executeRaw`ALTER TABLE "CommentRevision" DROP CONSTRAINT "qa_revision_refusal"`
    }
  })
})
