import type { Lead, Prisma } from '@prisma/client'
import type { DataAccessScope } from '@/lib/apiScope'
import { EntityWriteError } from '@/lib/entityWrite'
import { leadAssignmentData } from '@/lib/leadAssignmentPolicy'

function invalidAssignment(): never {
  // Keep malformed, nonexistent, foreign and forbidden assignment targets indistinguishable.
  throw new EntityWriteError(400, 'Invalid lead assignment')
}

function optionalId(value: unknown): number | null {
  if (value === undefined || value === null || value === '') return null
  if (typeof value !== 'number' && (typeof value !== 'string' || !/^\d+$/.test(value))) invalidAssignment()
  const id = Number(value)
  if (!Number.isInteger(id) || id < 1 || id > 2_147_483_647) invalidAssignment()
  return id
}

export async function assertLeadAssigneeInOrganization(
  db: Pick<Prisma.TransactionClient, 'user'>,
  organizationId: string,
  assignedToId: number | null,
): Promise<void> {
  if (assignedToId !== null && !await db.user.findFirst({
    where: { id: assignedToId, organizationId },
    select: { id: true },
  })) invalidAssignment()
}

export async function resolveManualLeadAssignment(
  db: Pick<Prisma.TransactionClient, 'user' | 'employee'>,
  organizationId: string,
  scope: DataAccessScope,
  body: { employeeId?: unknown; assignedToId?: unknown },
  existing?: Pick<Lead, 'employeeId'>,
): Promise<Partial<Pick<Lead, 'employeeId' | 'assignedToId'>>> {
  const hasEmployee = Object.hasOwn(body, 'employeeId')
  const hasUser = Object.hasOwn(body, 'assignedToId')
  if (existing && !hasEmployee && !hasUser) return {}

  const employeeId = optionalId(body.employeeId)
  const requestedUserId = optionalId(body.assignedToId)
  if (scope.restricted && (!scope.userId || (requestedUserId !== null && requestedUserId !== scope.userId))) {
    invalidAssignment()
  }

  let linkedUserId: number | null = null
  if (employeeId !== null) {
    const employee = await db.employee.findFirst({
      where: {
        id: employeeId,
        organizationId,
        // An unchanged historical Employee can be retained when editing.
        ...(employeeId !== existing?.employeeId ? { active: true } : {}),
      },
      select: { userId: true },
    })
    if (!employee) invalidAssignment()
    linkedUserId = employee.userId
  }

  const employeeAssignment = leadAssignmentData(employeeId, linkedUserId)
  if (!scope.restricted && employeeId !== null && requestedUserId !== null
      && requestedUserId !== employeeAssignment.assignedToId) {
    invalidAssignment()
  }

  // User-only edits preserve the existing Employee. Clearing the Employee
  // without a User explicitly supplied clears the derived assignment.
  const assignedToId = scope.restricted
    ? scope.userId
    : requestedUserId ?? employeeAssignment.assignedToId
  await assertLeadAssigneeInOrganization(db, organizationId, assignedToId)

  return { ...(!existing || hasEmployee ? { employeeId } : {}), assignedToId }
}
