import { Prisma } from '@prisma/client'
import type { DataAccessScope } from '@/lib/apiScope'
import { dispatchAssignmentPush } from '@/lib/assignmentDelivery'
import { isSessionVersionCurrent } from '@/lib/authToken'
import { BulkRequestError, buildCaseSelectionWhere, type BulkAction, type BulkSelection } from '@/lib/bulkActions'
import { BULK_MAX_RECORDS } from '@/lib/bulkSnapshot'
import { shouldRetirePersonalAppearTask } from '@/lib/caseImportantDateTasks'
import { caseStatusResolver } from '@/lib/caseI18n'
import { matchesCaseList } from '@/lib/caseListFilters'
import { leadAssignmentData } from '@/lib/leadAssignmentPolicy'
import { assertLeadBulkFilters, resolveLeadBulkWhere } from '@/lib/leadBulkSelection'
import { notificationEventsEnabled, notifyLeadAssignmentBatch } from '@/lib/notifications'
import { prisma } from '@/lib/prisma'
import { resolveStaffScope, type ResolvedStaffScope } from '@/lib/staffScope'

type BulkInput = {
  action: BulkAction
  selection: BulkSelection
  employeeId?: unknown
  statusId?: unknown
  statusReason?: unknown
  statusReasonComment?: unknown
}

type Args = {
  organizationId: string
  user: Record<string, unknown>
  input: BulkInput
  requestedStaffScope?: unknown
  // Only for existing internal callers. HTTP always resolves staff scope again in the transaction.
  scope?: DataAccessScope
}

type Tx = Prisma.TransactionClient
type LockedRecord = { id: string; updatedAt: Date }
const conflict = () => new BulkRequestError('Selection changed. Refresh the list and select records again.', 409)

function integerId(value: unknown) {
  const id = typeof value === 'number' || typeof value === 'string' && /^\d+$/.test(value) ? Number(value) : NaN
  return Number.isInteger(id) && id > 0 && id <= 2_147_483_647 ? id : null
}

function cleanText(value: unknown, maxLength = 500) {
  return typeof value === 'string' ? value.trim().slice(0, maxLength) : ''
}

async function validateEmployee(tx: Tx, organizationId: string, rawId: unknown) {
  const id = integerId(rawId)
  if (!id) throw new BulkRequestError('Invalid employee')
  const [employee] = await tx.$queryRaw<{ id: number; name: string; userId: number | null }[]>`
    SELECT id, name, "userId" FROM "Employee"
    WHERE id = ${id} AND "organizationId" = ${organizationId} AND active FOR SHARE
  `
  if (!employee) throw new BulkRequestError('Invalid employee')
  if (employee.userId !== null) {
    const linked = await tx.$queryRaw<{ id: number }[]>`
      SELECT id FROM "User" WHERE id = ${employee.userId} AND "organizationId" = ${organizationId} FOR SHARE
    `
    if (linked.length !== 1) throw new BulkRequestError('Invalid employee')
  }
  return employee
}

async function transaction<T>(args: Args, entity: 'lead' | 'case',
  run: (tx: Tx, scope: DataAccessScope, staffScope: ResolvedStaffScope | undefined, locked: LockedRecord[]) => Promise<T>,
) {
  const { organizationId, input, user } = args
  const ids = input.selection.mode === 'ids' ? input.selection.ids : input.selection.records.map(record => record.id)
  if (!ids.length || ids.length > BULK_MAX_RECORDS || new Set(ids).size !== ids.length) {
    throw new BulkRequestError('Invalid selection size', 413)
  }
  const userId = integerId(user.id)
  if (!userId) throw new BulkRequestError('Unauthorized', 401)
  try {
    return await prisma.$transaction(async tx => {
      // Re-read and hold organization configuration and authenticated membership
      // until commit. Row locks below are ordered, matching other entity writes.
      const org = await tx.$queryRaw<{ id: string }[]>`
        SELECT id FROM "Organization" WHERE id = ${organizationId} FOR SHARE
      `
      const [actor] = await tx.$queryRaw<{ role: string; restrictedAccess: boolean; sessionVersion: number }[]>`
        SELECT role, "restrictedAccess", "sessionVersion" FROM "User"
        WHERE id = ${userId} AND "organizationId" = ${organizationId} FOR SHARE
      `
      if (!org.length || !actor || !isSessionVersionCurrent(user, actor.sessionVersion)) {
        throw new BulkRequestError('Unauthorized', 401)
      }
      const scope = { userId, restricted: !['owner', 'admin'].includes(actor.role) && actor.restrictedAccess }
      if (scope.restricted && input.action !== 'change_status') throw new BulkRequestError('Forbidden', 403)
      const table = entity === 'lead' ? Prisma.sql`"Lead"` : Prisma.sql`"Case"`
      const owner = scope.restricted ? Prisma.sql`AND "assignedToId" = ${userId}` : Prisma.empty
      const locked = await tx.$queryRaw<LockedRecord[]>(Prisma.sql`
        SELECT id, "updatedAt" FROM ${table}
        WHERE "organizationId" = ${organizationId} ${owner} AND id IN (${Prisma.join(ids)})
        ORDER BY id FOR UPDATE
      `)
      if (locked.length !== ids.length) throw conflict()
      if (input.selection.mode === 'snapshot_v2') {
        const versions = new Map(input.selection.records.map(record => [record.id, +record.updatedAt]))
        if (locked.some(record => versions.get(record.id) !== +record.updatedAt)) throw conflict()
      }
      const staffScope = input.selection.mode === 'snapshot_v2'
        ? await resolveStaffScope(args.requestedStaffScope, user, organizationId, scope, tx)
        : undefined
      if (staffScope && staffScope.kind !== 'all' && staffScope.employeeId !== null) {
        const [employee] = await tx.$queryRaw<{ userId: number | null }[]>`
          SELECT "userId" FROM "Employee" WHERE id = ${staffScope.employeeId}
          AND "organizationId" = ${organizationId} AND active FOR SHARE
        `
        if (!employee || employee.userId !== staffScope.userId) throw conflict()
      }
      return run(tx, scope, staffScope, locked)
    }, {
      // Re-read related filter inputs after waiting on record locks, not
      // from a snapshot taken before a competing write commits.
      isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted,
      timeout: 15_000,
    })
  } catch (error) {
    const e = error as { code?: string; meta?: { code?: string } }
    if (e.code === 'P2034' || e.code === 'P2028' || e.code === 'P2024'
      || e.code === 'P2010' && ['40001', '40P01', '55P03', '57014'].includes(e.meta?.code ?? '')) throw conflict()
    throw error
  }
}

function nextVersion(records: LockedRecord[]) {
  return new Date(records.reduce((max, row) => Math.max(max, +row.updatedAt + 1), Date.now()))
}

export async function executeLeadBulkAction(args: Args) {
  const { organizationId, user, input } = args
  const result = await transaction(args, 'lead', async (tx, scope, staffScope, locked) => {
    const where = resolveLeadBulkWhere(input.selection, scope, organizationId, staffScope)
    const records = await tx.lead.findMany({
      where, select: {
        id: true, organizationId: true, updatedAt: true, createdAt: true, status: true,
        employeeId: true, assignedToId: true, fullName: true, firstName: true, lastName: true,
      },
    })
    if (records.length !== locked.length) throw conflict()
    const matched = records.length
    const ids = records.map(record => record.id)
    if (input.selection.mode === 'snapshot_v2' && input.selection.filters) {
      await assertLeadBulkFilters(tx, organizationId, scope.userId!, ids, input.selection.filters)
    }

    if (input.action !== 'change_status') {
      const employee = input.action === 'assign_employee' ? await validateEmployee(tx, organizationId, input.employeeId) : null
      const data = leadAssignmentData(employee?.id, employee?.userId)
      const previous = records.filter(record => record.employeeId !== data.employeeId || record.assignedToId !== data.assignedToId)
      const changedIds = previous.map(row => row.id)
      let pushEntities: string[] = []
      if (previous.length) {
        const updatedAt = nextVersion(previous)
        const update = await tx.lead.updateMany({ where: { organizationId, id: { in: changedIds } }, data: { ...data, updatedAt } })
        if (update.count !== previous.length) throw conflict()
        if (employee?.userId && notificationEventsEnabled(organizationId)) {
          const updated = previous.map(row => ({ ...row, ...data, updatedAt }))
          if ((await notifyLeadAssignmentBatch(tx, organizationId, updated, previous)).length) pushEntities = changedIds
        }
      }
      return { matched, updated: previous.length, employee: employee ? { id: employee.id, name: employee.name } : null, pushEntities }
    }

    const statusId = integerId(input.statusId)
    if (!statusId) throw new BulkRequestError('Status is required')
    const [status] = await tx.$queryRaw<{ id: number; name: string; requireReason: boolean; reasons: unknown }[]>`
      SELECT id, name, "requireReason", reasons FROM "LeadStatus"
      WHERE id = ${statusId} AND "organizationId" = ${organizationId} FOR SHARE
    `
    if (!status) throw new BulkRequestError('Lead status not found', 404)
    const reason = cleanText(input.statusReason, 160)
    const comment = cleanText(input.statusReasonComment)
    const allowedReasons = Array.isArray(status.reasons) ? status.reasons.map(String) : []
    if (status.requireReason && !reason) throw new BulkRequestError('Status change reason is required')
    if (status.requireReason && allowedReasons.length && !allowedReasons.includes(reason)) throw new BulkRequestError('Invalid status change reason')

    const changed = records.filter(record => record.status !== status.name)
    if (changed.length) {
      const now = new Date()
      const update = await tx.lead.updateMany({
        where: { organizationId, id: { in: changed.map(record => record.id) } },
        data: { status: status.name, updatedAt: nextVersion(changed),
          statusReason: status.requireReason ? reason : null,
          statusReasonComment: status.requireReason ? comment || null : null },
      })
      if (update.count !== changed.length) throw conflict()
      const history = changed.flatMap(record => {
        const base = { organizationId, leadId: record.id, authorId: Number(user.id), contactAt: now }
        return [
          { ...base, note: `Статус изменен: ${record.status || '—'} -> ${status.name}` },
          ...(status.requireReason ? [{ ...base, note: [`Причина статуса: ${reason}`, comment ? `Комментарий: ${comment}` : ''].filter(Boolean).join('. ') }] : []),
        ]
      })
      for (let i = 0; i < history.length; i += 500) await tx.leadContactHistory.createMany({ data: history.slice(i, i + 500) })
    }
    return { matched, updated: changed.length, status, pushEntities: [] as string[] }
  })
  const { pushEntities, ...response } = result
  if (pushEntities.length) await dispatchAssignmentPush(organizationId, pushEntities)
  return response
}

export async function executeCaseBulkAction(args: Args) {
  const { organizationId, user, input } = args
  const filters = input.selection.mode === 'snapshot_v2' ? input.selection.filters : undefined
  const search = filters?.search
  const activeFilter = filters?.activeFilter
  if (filters && (typeof search !== 'string' || typeof activeFilter !== 'string' || search.length > 2000 || activeFilter.length > 2000)) {
    throw new BulkRequestError('Invalid case filters')
  }
  return transaction(args, 'case', async (tx, scope, staffScope, locked) => {
    const records = await tx.case.findMany({
      where: buildCaseSelectionWhere(input.selection, scope, organizationId, staffScope),
      select: {
        id: true, updatedAt: true, status: true, personalAppearDate: true, assignedToId: true, employeeId: true,
        contractSigned: true, totalPaid: true, totalValue: true,
        client: { select: { firstName: true, lastName: true, phone: true } },
        employee: { select: { name: true } },
      },
    })
    const resolveStatus = filters ? caseStatusResolver(await tx.caseStatus.findMany({
      where: { organizationId }, select: { name: true },
    })) : undefined
    if (records.length !== locked.length || filters && records.some(record => !matchesCaseList(record, {
      search: search as string, activeFilter: activeFilter as string,
    }, resolveStatus))) throw conflict()
    const matched = records.length
    if (input.action !== 'change_status') {
      const employee = input.action === 'assign_employee' ? await validateEmployee(tx, organizationId, input.employeeId) : null
      const data = { employeeId: employee?.id ?? null, assignedToId: employee?.userId ?? null }
      const changed = records.filter(record => record.employeeId !== data.employeeId || record.assignedToId !== data.assignedToId)
      if (changed.length) {
        const update = await tx.case.updateMany({
          where: { organizationId, id: { in: changed.map(record => record.id) } },
          data: { ...data, updatedAt: nextVersion(changed) },
        })
        if (update.count !== changed.length) throw conflict()
      }
      return { matched, updated: changed.length, employee: employee ? { id: employee.id, name: employee.name } : null }
    }

    const statusId = integerId(input.statusId)
    if (!statusId) throw new BulkRequestError('Status is required')
    const [status] = await tx.$queryRaw<{ id: number; name: string }[]>`
      SELECT id, name FROM "CaseStatus" WHERE id = ${statusId} AND "organizationId" = ${organizationId} FOR SHARE
    `
    if (!status) throw new BulkRequestError('Case status not found', 404)
    const changed = records.filter(record => record.status !== status.name)
    if (changed.length) {
      const changedAt = new Date()
      const update = await tx.case.updateMany({
        where: { organizationId, id: { in: changed.map(record => record.id) } },
        data: { status: status.name, updatedAt: nextVersion(changed) },
      })
      if (update.count !== changed.length) throw conflict()
      const history = changed.map(record => ({
        caseId: record.id, fromStatus: record.status, toStatus: status.name, changedBy: String(user.name || 'User'), changedAt,
      }))
      for (let i = 0; i < history.length; i += 500) await tx.statusHistory.createMany({ data: history.slice(i, i + 500) })
      const retireIds = changed.filter(record => shouldRetirePersonalAppearTask(
        record.personalAppearDate, [{ fromStatus: record.status, changedAt }], changedAt,
      )).map(record => record.id)
      if (retireIds.length) {
        // Delete only the exact generated reminder, not descriptions with
        // coincidentally similar text. Keep retirement and history atomic.
        await tx.$executeRaw(Prisma.sql`
          DELETE FROM "Task" t WHERE t."organizationId" = ${organizationId}
          AND t.description LIKE '%"caseImportantDate"%'
          AND (CASE WHEN pg_input_is_valid(t.description, 'jsonb')
            THEN t.description::jsonb END)->'caseImportantDate'->>'kind' = 'personalAppearDate'
          AND (CASE WHEN pg_input_is_valid(t.description, 'jsonb')
            THEN t.description::jsonb END)->'caseImportantDate'->>'caseId' IN (${Prisma.join(retireIds)})
        `)
      }
    }
    return { matched, updated: changed.length, status }
  })
}
