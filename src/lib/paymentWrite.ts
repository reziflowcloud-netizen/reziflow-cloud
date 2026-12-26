import { NextResponse, type NextRequest } from 'next/server'
import { prisma } from './prisma'
import { getOrganizationId, getUser } from './auth'
import { taskWhereForScope } from './apiScope'
import { actualizationRef } from './documentActualizationPolicy'
import { caseChildWhere } from './nestedResourceScope'
import { paymentGrosz } from './paymentAmount'

type Method = 'POST' | 'PATCH' | 'DELETE'
type Params = { id: string; paymentId?: string }
class PaymentError extends Error {
  constructor(public status: number, message: string) { super(message) }
}
function missing(): never { throw new PaymentError(404, 'Not found') }
function conflict(): never { throw new PaymentError(409, 'Check payment amount or refresh the case') }

export async function writePayment(request: NextRequest, params: Params, method: Method) {
  const user = await getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const organizationId = getOrganizationId(user)
  const userId = Number(user.id)
  const body = method === 'DELETE' ? {} : await request.json().catch(() => null)
  const amount = method === 'DELETE' ? 0 : paymentGrosz(body?.amount)
  const date = body?.date ? new Date(body.date) : new Date()
  if (amount === null || !Number.isFinite(date.getTime()) ||
      (body.note != null && typeof body.note !== 'string') ||
      (body.planTaskId !== undefined && (method !== 'POST' || typeof body.planTaskId !== 'string' || !body.planTaskId))) {
    return NextResponse.json({ error: 'Invalid payment' }, { status: 400 })
  }
  try {
    const result = await prisma.$transaction(async tx => {
      // Read the latest assignment and parent version after earlier writers commit.
      const [record] = await tx.$queryRaw<Array<{
        totalPaid: number; updatedAt: Date; assignedToId: number | null; caseNumber: string | null
      }>>`SELECT "totalPaid", "updatedAt", "assignedToId", "caseNumber" FROM "Case"
          WHERE id = ${params.id} AND "organizationId" = ${organizationId} FOR UPDATE`
      if (!record) missing()
      const actor = await tx.user.findFirst({
        where: { id: userId, organizationId, sessionVersion: Number(user.sessionVersion ?? 0) },
        select: { role: true, restrictedAccess: true },
      })
      if (!actor) missing()
      const restricted = actor.role !== 'admin' && actor.role !== 'owner' && actor.restrictedAccess
      if (restricted && record.assignedToId !== userId) missing()

      const where = params.paymentId && caseChildWhere(params.id, params.paymentId)
      const existing = where && await tx.payment.findFirst({ where, select: { amount: true } })
      if (method !== 'POST' && !existing) missing()
      const prior = paymentGrosz(record.totalPaid, true)
      const old = existing ? paymentGrosz(existing.amount, true) : 0
      if (prior === null || old === null) conflict()
      // Preserve the signed difference with the journal, including opening balances.
      const next = prior + amount - old
      if (paymentGrosz(next / 100) !== next) conflict()

      if (body.planTaskId) {
        const scope = taskWhereForScope({ restricted, userId }, organizationId, { id: body.planTaskId })
        const task = await tx.task.findFirst({ where: scope })
        if (!task) missing()
        if (task.status === 'done' || actualizationRef(task)) conflict()
        let meta
        try { meta = JSON.parse(task.description || '{}') } catch { conflict() }
        const plan = meta?.paymentPlan
        if (plan) {
          if (plan.caseId !== params.id || paymentGrosz(plan.amount) !== amount) conflict()
        } else {
          // A legacy reminder may identify a case only by its unique case number.
          const legacy = task.title.match(/^(?:Получить платеж|Отримати платіж|Odebrać płatność)\s+([\d.,]+)\s*zł/i)
          if (!legacy || !record.caseNumber || !String(meta?.reminderNote).endsWith(': ' + record.caseNumber) ||
              paymentGrosz(legacy[1]) !== amount ||
              await tx.case.count({ where: { organizationId, caseNumber: record.caseNumber } }) !== 1) conflict()
        }
        const removed = await tx.task.deleteMany({ where: { ...scope, updatedAt: task.updatedAt, status: task.status } })
        if (removed.count !== 1) conflict()
      }

      const data = { amount: amount / 100, note: body.note || null, specialMethod: body.specialMethod === true, date }
      const payment = !where
        ? await tx.payment.create({ data: { caseId: params.id, ...data } })
        : method === 'PATCH'
          ? await tx.payment.update({ where, data })
          : await tx.payment.delete({ where })
      await tx.case.update({
        where: { id: params.id, organizationId },
        data: { totalPaid: next / 100, updatedAt: new Date(Math.max(Date.now(), record.updatedAt.getTime() + 1)) },
      })
      return method === 'DELETE' ? { success: true } : payment
    }, { timeout: 10000 })
    return NextResponse.json(result)
  } catch (error) {
    if (error instanceof PaymentError) return NextResponse.json({ error: error.message }, { status: error.status })
    throw error
  }
}
