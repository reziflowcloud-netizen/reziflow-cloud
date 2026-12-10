import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { readFileSync } from 'node:fs'
import { dirname, posix, resolve } from 'node:path'

// Use the original release's generated client; never fall back to app config.
const url = new URL(process.env.COMMENT_COMPAT_QA_URL ?? 'about:blank')
assert.equal(url.protocol, 'postgresql:')
assert.equal(url.hostname, '127.0.0.1')
assert.ok(url.port && url.port !== '5432' && /^\/legalhub_runner_/.test(url.pathname))
const require = createRequire(resolve(process.env.COMMENT_COMPAT_OLD_CHECKOUT, 'package.json'))
const { PrismaClient } = require('@prisma/client')
const ts = require('typescript')
const { NextRequest } = require('next/server')
const db = new PrismaClient({ datasourceUrl: url.href })
const original = { id: 'legacy-comment-fixed', caseId: 'legacy-case-fixed', author: 'Historical QA Author',
  text: 'Original synthetic comment', createdAt: new Date('2020-05-04T03:02:01.000Z') }
try {
  if (process.argv[2] === 'before') {
    const org = await db.organization.create({ data: { name: 'Synthetic QA', slug: 'review-old-new-comment' } })
    await db.user.create({ data: { organizationId: org.id, name: 'Old application QA',
      email: 'old-comment-fixture@example.test', password: 'no-login', role: 'admin' } })
    const client = await db.client.create({ data: { organizationId: org.id, firstName: 'QA', lastName: 'Only' } })
    await db.case.create({ data: { id: original.caseId, organizationId: org.id, clientId: client.id } })
    await db.comment.create({ data: original })
  } else {
    assert.deepEqual(await db.comment.findUniqueOrThrow({ where: { id: original.id } }), original)
    const actor = await db.user.findUniqueOrThrow({ where: { email: 'old-comment-fixture@example.test' } })
    const cache = new Map()
    function load(path) {
      const key = posix.normalize(path).replace(/\.ts$/, '')
      if (key === 'src/lib/prisma') return { prisma: db }
      if (key === 'src/lib/auth') return { getUser: async () => actor, getOrganizationId: user => user.organizationId }
      if (cache.has(key)) return cache.get(key)
      const exports = {}
      cache.set(key, exports)
      const { outputText } = ts.transpileModule(readFileSync(resolve(process.env.COMMENT_COMPAT_OLD_CHECKOUT, key + '.ts'), 'utf8'), {
        compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
      })
      new Function('require', 'exports', outputText)(id => id.startsWith('@/') ? load('src/' + id.slice(2))
        : id.startsWith('.') ? load(posix.join(dirname(key).replaceAll('\\', '/'), id)) : require(id), exports)
      return exports
    }
    const path = 'http://127.0.0.1/api/cases/' + original.caseId
    const params = { params: { id: original.caseId } }
    const fetchOld = () => load('src/app/api/cases/[id]/route').GET(new NextRequest(path), params)
    const old = await fetchOld()
    assert.equal(old.status, 200)
    const serialized = { ...original, createdAt: original.createdAt.toISOString() }
    assert.deepEqual((await old.json()).comments, [serialized])
    const response = await load('src/app/api/cases/[id]/comments/route').POST(new NextRequest(path + '/comments', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text: 'Old create works' }),
    }), params)
    assert.equal(response.status, 200)
    const added = await response.json()
    assert.equal(added.text, 'Old create works')
    const after = await fetchOld()
    assert.equal(after.status, 200)
    assert.deepEqual((await after.json()).comments, [added, serialized])
    console.log('PASS old released Case GET/POST on migrated database; pre-existing comment unchanged')
  }
} finally { await db.$disconnect() }
