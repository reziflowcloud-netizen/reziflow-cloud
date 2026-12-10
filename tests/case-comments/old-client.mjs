import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { resolve } from 'node:path'

// Use the original release's generated client; never fall back to app config.
const url = new URL(process.env.COMMENT_COMPAT_QA_URL ?? 'about:blank')
assert.equal(url.protocol, 'postgresql:')
assert.equal(url.hostname, '127.0.0.1')
assert.ok(url.port && url.port !== '5432' && /^\/legalhub_runner_/.test(url.pathname))
const require = createRequire(resolve(process.env.COMMENT_COMPAT_OLD_CHECKOUT, 'package.json'))
const { PrismaClient } = require('@prisma/client')
const db = new PrismaClient({ datasourceUrl: url.href })
const original = { id: 'legacy-comment-fixed', caseId: 'legacy-case-fixed', author: 'Historical QA Author',
  text: 'Original synthetic comment', createdAt: new Date('2020-05-04T03:02:01.000Z') }
try {
  if (process.argv[2] === 'before') {
    const org = await db.organization.create({ data: { name: 'Synthetic QA', slug: 'review-old-new-comment' } })
    const client = await db.client.create({ data: { organizationId: org.id, firstName: 'QA', lastName: 'Only' } })
    await db.case.create({ data: { id: original.caseId, organizationId: org.id, clientId: client.id } })
    await db.comment.create({ data: original })
  } else {
    assert.deepEqual(await db.comment.findUniqueOrThrow({ where: { id: original.id } }), original)
    const record = await db.case.findUniqueOrThrow({ where: { id: original.caseId }, include: { comments: true } })
    assert.deepEqual(record.comments, [original])
    const added = await db.comment.create({ data: { caseId: original.caseId, author: 'Old application QA', text: 'Old create works' } })
    assert.equal(added.text, 'Old create works')
    console.log('PASS old released Prisma read/create on migrated database; pre-existing comment unchanged')
  }
} finally { await db.$disconnect() }
