// Offline fixture only. Run after applying the schema to a disposable QA database.
// AI_SETTINGS_QA_URL is the same loopback-only input as the conference browser test.
// No application endpoints, notifications, uploads, webhooks or billing handlers run.
import { PrismaClient } from '@prisma/client'
import { pathToFileURL } from 'node:url'

const slug = 'legalhub-public-demo-v1'
const name = 'LegalHub · DEMO'
const email = 'conference-visitor@example.invalid'
const password = '!disabled-public-demo-v1!' // intentionally not a bcrypt credential
const examples = [
  ['01', 'Warszawa', 'Новый', 'Подготовить перечень документов'],
  ['02', 'Kraków', 'В работе', 'Проверить комплект документов'],
  ['03', 'Gdańsk', 'Ожидание', 'Уточнить статус заявления'],
]

function requireFixture(ok) {
  if (!ok) throw new Error('Public demo fixture refused. Check the disposable target and tenant state.')
}

export function demoTarget(raw) {
  const match = /^postgresql:\/\/synthetic:synthetic-ci-only@127\.0\.0\.1:([1-9]\d{3,4})\/(ai_settings_qa|demo696_qa)$/.exec(raw)
  requireFixture(match && Number(match[1]) > 1024 && Number(match[1]) !== 5432 && Number(match[1]) <= 65535)
  return { url: raw, database: match[2] }
}

async function populate(tx) {
  const { id: organizationId } = await tx.organization.create({
    data: { slug, name, status: 'active', notificationAutomationEnabled: false },
  })
  const { id: userId } = await tx.user.create({ data: {
    organizationId, email, password, name: 'Demo Visitor', role: 'employee', restrictedAccess: true,
  } })
  const { id: employeeId } = await tx.employee.create({
    data: { organizationId, userId, name: 'Demo Visitor', active: true },
  })
  const { id: serviceId } = await tx.service.create({
    data: { organizationId, name: 'DEMO · Временное проживание', price: 0 },
  })
  const scope = { organizationId, assignedToId: userId }
  for (const [order, [number, city, status, title]] of examples.entries()) {
    await tx.leadStatus.create({ data: { organizationId, name: status, order } })
    await tx.caseStatus.create({ data: { organizationId, name: status, order } })
    await tx.lead.create({ data: {
      ...scope, employeeId, status, firstName: 'Demo', lastName: 'Lead ' + number,
      fullName: 'Demo Lead ' + number, source: 'manual', city,
    } })
    const { id: clientId } = await tx.client.create({ data: {
      ...scope, firstName: 'Demo', lastName: 'Client ' + number, city,
    } })
    await tx.case.create({ data: {
      ...scope, clientId, employeeId, serviceId, status, caseNumber: 'DEMO-' + number,
    } })
    await tx.task.create({ data: {
      ...scope, title: 'DEMO · ' + title, clientName: 'Demo Client ' + number,
      dueDate: new Date(Date.now() + (order + 2) * 86400000),
    } })
  }
}

// Never promote an existing user, overwrite a tenant, or reset altered sample data.
async function verify(tx) {
  const org = await tx.organization.findUnique({
    where: { slug },
    select: {
      id: true, name: true, status: true, billingProvider: true, notificationAutomationEnabled: true,
      users: { select: { id: true, email: true, role: true, restrictedAccess: true, password: true } },
      employees: { select: { id: true, active: true, userId: true } },
      _count: { select: { metaLeadAdsBindings: true, pushSubscriptions: true, leadChannelRoutes: true,
        services: true, leads: true, clients: true, cases: true, tasks: true } },
    },
  })
  requireFixture(org?.name === name && org.status === 'active' && org.billingProvider === 'manual' &&
    !org.notificationAutomationEnabled && org.users.length === 1 && org.employees.length === 1)
  const [user] = org.users, [employee] = org.employees, counts = org._count
  requireFixture(user.email === email && user.password === password && user.role === 'employee' &&
    user.restrictedAccess && employee.userId === user.id && employee.active)
  requireFixture(!counts.metaLeadAdsBindings && !counts.pushSubscriptions && !counts.leadChannelRoutes &&
    counts.services === 1 && ['leads','clients','cases','tasks'].every(k => counts[k] === examples.length))
  const where = { organizationId: org.id, assignedToId: user.id }
  requireFixture(await tx.lead.count({ where: { ...where, employeeId: employee.id } }) === examples.length)
  requireFixture(await tx.case.count({ where: { ...where, employeeId: employee.id, client: where,
    service: { organizationId: org.id }, totalValue: 0, totalPaid: 0, payments: { none: {} } } }) === examples.length)
  requireFixture(await tx.task.count({ where }) === examples.length)
  return { organizationId: org.id, userId: user.id }
}

export async function seedPublicDemo() {
  const target = demoTarget(process.env.AI_SETTINGS_QA_URL)
  const db = new PrismaClient({ datasourceUrl: target.url, log: [] })
  try {
    return await db.$transaction(async tx => {
      const [row] = await tx.$queryRaw`SELECT current_database() AS db, current_user::text AS actor`
      requireFixture(row.db === target.database && row.actor === 'synthetic')
      await tx.$queryRaw`SELECT 1 FROM pg_advisory_xact_lock(hashtextextended(${slug},0))`
      const created = !await tx.organization.findUnique({ where: { slug }, select: { id: true } })
      if (created) await populate(tx)
      return { ...await verify(tx), created }
    }, { timeout: 15000 })
  } finally {
    await db.$disconnect()
  }
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  try {
    const { created } = await seedPublicDemo()
    console.log(created ? 'PUBLIC_DEMO_CREATED' : 'PUBLIC_DEMO_VERIFIED')
  } catch {
    console.error('PUBLIC_DEMO_REFUSED')
    process.exitCode = 1
  }
}
