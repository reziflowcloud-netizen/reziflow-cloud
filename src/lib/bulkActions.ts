import type { DataAccessScope } from '@/lib/apiScope'
import { caseWhereForScope } from '@/lib/apiScope'
import { isArchiveCaseStatus } from '@/lib/caseI18n'
import { applyCaseStaffScope, type ResolvedStaffScope } from '@/lib/staffScope'

export const BULK_ACTIONS = ['assign_employee', 'unassign_employee', 'change_status'] as const
export type BulkAction = typeof BULK_ACTIONS[number]

export type BulkSelection =
  | { mode: 'ids'; ids: string[] }
  | { mode: 'filtered'; filters: Record<string, unknown>; excludedIds: string[]; expectedIds?: string[] }

export class BulkRequestError extends Error {
  status: number

  constructor(message: string, status = 400) {
    super(message)
    this.name = 'BulkRequestError'
    this.status = status
  }
}

function cleanString(value: unknown, maxLength = 160) {
  return String(value ?? '').trim().slice(0, maxLength)
}

function cleanIdList(value: unknown, limit: number) {
  if (!Array.isArray(value)) return []
  const ids = Array.from(new Set(value.map(item => cleanString(item, 80)).filter(Boolean)))
  if (ids.length > limit) throw new BulkRequestError(`Too many record IDs (maximum ${limit})`)
  return ids
}

export function parseBulkAction(value: unknown): BulkAction {
  if (!BULK_ACTIONS.includes(value as BulkAction)) throw new BulkRequestError('Unsupported bulk action')
  return value as BulkAction
}

export function parseBulkSelection(value: unknown, entity: 'cases' | 'leads'): BulkSelection {
  const selection = value && typeof value === 'object' ? value as Record<string, unknown> : {}
  if (selection.mode === 'ids') {
    const ids = cleanIdList(selection.ids, 2_000)
    if (!ids.length) throw new BulkRequestError('Select at least one record')
    return { mode: 'ids', ids }
  }
  // Old server bundles must reject the Leads snapshot mode instead of dropping
  // its new date filter and mutating a broader selection.
  const leadSnapshot = entity === 'leads' && selection.mode === 'filtered_leads_snapshot'
  if ((entity === 'cases' && selection.mode === 'filtered') || leadSnapshot) {
    const filters = selection.filters && typeof selection.filters === 'object'
      ? selection.filters as Record<string, unknown>
      : {}
    return {
      mode: 'filtered',
      filters,
      excludedIds: cleanIdList(selection.excludedIds, 2_000),
      ...(leadSnapshot
        ? { expectedIds: cleanIdList(selection.expectedIds, 20_000) }
        : {}),
    }
  }
  if (entity === 'leads' && selection.mode === 'filtered') {
    throw new BulkRequestError('Refresh the Leads page and select again.', 409)
  }
  throw new BulkRequestError('Invalid selection mode')
}

const CLOSED_CASE_TOKENS = [
  'архив', 'архів', 'archive', 'archiw', 'отказ', 'відмова', 'odmowa',
  'refusal', 'rejected', 'закрыт', 'закрит', 'closed', 'zamkni',
]

export function buildCaseFilteredWhere(
  scope: DataAccessScope,
  organizationId: string,
  filters: Record<string, unknown>,
  excludedIds: string[] = [],
  staffScope?: ResolvedStaffScope,
) {
  const where: any = caseWhereForScope(scope, organizationId)
  const and: any[] = []
  const search = cleanString(filters.search)
  const activeFilter = cleanString(filters.activeFilter)

  if (excludedIds.length) where.id = { notIn: excludedIds }
  if (activeFilter === 'active') {
    for (const token of CLOSED_CASE_TOKENS) {
      and.push({ NOT: { status: { contains: token, mode: 'insensitive' } } })
    }
  } else if (activeFilter === 'no_pay') {
    and.push({ contractSigned: true }, { totalPaid: 0 }, { totalValue: { gt: 0 } })
  } else if (activeFilter && activeFilter !== 'all' && activeFilter !== 'Все') {
    if (isArchiveCaseStatus(activeFilter)) {
      and.push({
        OR: ['архив', 'архів', 'archive', 'archiw'].map(token => ({
          status: { contains: token, mode: 'insensitive' },
        })),
      })
    } else {
      where.status = activeFilter
    }
  }

  if (search) {
    const contains = { contains: search, mode: 'insensitive' }
    and.push({
      OR: [
        { client: { is: { firstName: contains } } },
        { client: { is: { lastName: contains } } },
        { client: { is: { phone: contains } } },
        { employee: { is: { name: contains } } },
      ],
    })
  }

  if (and.length) where.AND = and
  return staffScope ? applyCaseStaffScope(where, staffScope) : where
}

export function buildCaseSelectionWhere(
  selection: BulkSelection,
  scope: DataAccessScope,
  organizationId: string,
  staffScope?: ResolvedStaffScope,
) {
  return selection.mode === 'ids'
    ? (staffScope
        ? applyCaseStaffScope(caseWhereForScope(scope, organizationId, { id: { in: selection.ids } }), staffScope)
        : caseWhereForScope(scope, organizationId, { id: { in: selection.ids } }))
    : buildCaseFilteredWhere(scope, organizationId, selection.filters, selection.excludedIds, staffScope)
}
