import assert from 'node:assert/strict'
import test from 'node:test'
import { randomUUID } from 'node:crypto'
import { PrismaClient } from '@prisma/client'
import { listNotifications, notificationUser } from '../src/lib/notifications.ts'

const databaseUrl = process.env.NOTIFICATIONS_TEST_DATABASE_URL
test('native PostgreSQL notification cursor: timezone, ties, multiple pages and scope', { skip: !databaseUrl }, async t => {
  const url = new URL(databaseUrl)
  assert.ok(['127.0.0.1', 'localhost'].includes(url.hostname) && url.pathname.includes('notifications_qa'))
  const db = new PrismaClient({ datasourceUrl: databaseUrl })
  const org = await db.organization.create({ data: { name: 'Synthetic pagination', slug: `pagination-qa-${randomUUID()}` } })
  t.after(async () => { await db.organization.delete({ where: { id: org.id } }); await db.$disconnect() })
  const makeUser = () => db.user.create({ data: { organizationId: org.id, name: 'Synthetic', email: `${randomUUID()}@example.test`, password: 'no-login', role: 'employee', restrictedAccess: true } })
  const owner = await makeUser(), other = await makeUser()
  const user = await notificationUser(owner.id, org.id, db)
  const task = await db.task.create({ data: { organizationId: org.id, assignedToId: owner.id, title: 'Synthetic' } })
  const hidden = await db.task.create({ data: { organizationId: org.id, assignedToId: other.id, title: 'Hidden' } })
  const rows = Array.from({ length: 95 }, (_, i) => ({
    id: `page-${String(i).padStart(3, '0')}-${randomUUID()}`, organizationId: org.id, userId: owner.id,
    type: 'task_due', title: 'Synthetic', body: '', entityType: 'task', entityId: task.id,
    deepLink: '/tasks', dedupeKey: `page-${i}`, createdAt: new Date(Date.UTC(2026, 9, 25, 0, 0, Math.floor(i / 35))),
  }))
  await db.notification.createMany({ data: rows })
  const hiddenNotice = await db.notification.create({ data: { ...rows[0], id: randomUUID(), entityId: hidden.id, dedupeKey: 'hidden' } })
  const foreignUser = await db.notification.create({ data: { ...rows[0], id: randomUUID(), userId: other.id, dedupeKey: 'other-user' } })
  const expected = (await db.notification.findMany({ where: { id: { in: rows.map(row => row.id) } }, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], select: { id: true } })).map(row => row.id)
  for (const zone of ['UTC', 'Europe/Warsaw', 'America/New_York', 'Pacific/Honolulu']) {
    await t.test(zone, async () => {
      await db.$transaction(async tx => {
        await tx.$queryRaw`SELECT set_config('TimeZone', ${zone}, true)`
        const seen = []; const lengths = []; let cursor = null
        do {
          const page = await listNotifications(user, cursor, tx)
          lengths.push(page.items.length); seen.push(...page.items.map(row => row.id)); cursor = page.nextCursor
          assert.ok(lengths.length <= 4, 'cursor must progress')
        } while (cursor)
        assert.deepEqual(lengths, [30, 30, 30, 5]); assert.deepEqual(seen, expected)
        assert.equal(new Set(seen).size, 95); assert.ok(!seen.includes(hiddenNotice.id))
        for (const invalid of ['missing', foreignUser.id]) await assert.rejects(listNotifications(user, invalid, tx), /Invalid cursor/)
        await assert.rejects(listNotifications({ ...user, organizationId: 'foreign' }, rows[0].id, tx), /Invalid cursor/)
      }, { timeout: 15000 })
    })
  }
})
