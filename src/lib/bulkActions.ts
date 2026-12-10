import type { DataAccessScope } from '@/lib/apiScope'
import { caseWhereForScope } from '@/lib/apiScope'
import { applyCaseStaffScope, type ResolvedStaffScope } from '@/lib/staffScope'
import { BodyLimitError, readBoundedBody } from '@/lib/boundedBody'
import { BULK_BODY_LIMIT, BULK_MAX_RECORDS } from '@/lib/bulkSnapshot'

export const BULK_ACTIONS = ['assign_employee', 'unassign_employee', 'change_status'] as const
export type BulkAction = typeof BULK_ACTIONS[number]

export type BulkSelection =
  | { mode: 'ids'; ids: string[] }
  | { mode: 'snapshot_v2'; records: { id: string; updatedAt: Date }[]; filters?: Record<string, unknown> }

export class BulkRequestError extends Error {
  status: number

  constructor(message: string, status = 400) {
    super(message)
    this.name = 'BulkRequestError'
    this.status = status
  }
}

export function parseBulkAction(value: unknown): BulkAction {
  if (!BULK_ACTIONS.includes(value as BulkAction)) throw new BulkRequestError('Unsupported bulk action')
  return value as BulkAction
}

export function parseBulkSelection(value: unknown): BulkSelection {
  const selection = value && typeof value === 'object' ? value as Record<string, unknown> : {}
  // Neither an already-open old client nor an old server may silently expand a selection.
  if (selection.mode !== 'snapshot_v2') {
    throw new BulkRequestError('Refresh the page and select records again.', 409)
  }
  if (!Array.isArray(selection.records) || !selection.records.length) throw new BulkRequestError('Select at least one record')
  if (selection.records.length > BULK_MAX_RECORDS) throw new BulkRequestError(`Too many selected records (maximum ${BULK_MAX_RECORDS})`, 413)
  const seen = new Set<string>()
  const records = selection.records.map(record => {
    const id = record?.id
    const raw = record?.updatedAt
    if (typeof id !== 'string' || !/^[a-zA-Z0-9_-]{1,80}$/.test(id) || seen.has(id)
      || typeof raw !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(raw)) {
      throw new BulkRequestError('Invalid selection snapshot')
    }
    const updatedAt = new Date(raw)
    if (!Number.isFinite(+updatedAt) || updatedAt.toISOString() !== raw) throw new BulkRequestError('Invalid selection snapshot')
    seen.add(id)
    return { id, updatedAt }
  })
  const filters = selection.filters
  if (filters !== undefined && (!filters || typeof filters !== 'object' || Array.isArray(filters))) {
    throw new BulkRequestError('Invalid selection filters')
  }
  return { mode: 'snapshot_v2', records, filters: filters as Record<string, unknown> | undefined }
}

export async function readBulkBody(request: Request) {
  try {
    const data = await readBoundedBody(request.body, BULK_BODY_LIMIT, request.headers.get('content-length'))
    const body = JSON.parse(new TextDecoder().decode(data))
    if (!body || typeof body !== 'object' || Array.isArray(body)) throw new BulkRequestError('Invalid bulk request')
    return body
  } catch (error) {
    if (error instanceof BodyLimitError) throw new BulkRequestError('Bulk request too large', 413)
    throw new BulkRequestError('Invalid bulk request')
  }
}

export function buildCaseSelectionWhere(
  selection: BulkSelection,
  scope: DataAccessScope,
  organizationId: string,
  staffScope?: ResolvedStaffScope,
) {
  const ids = selection.mode === 'ids' ? selection.ids : selection.records.map(record => record.id)
  const base = caseWhereForScope(scope, organizationId, { id: { in: ids } })
  return staffScope ? applyCaseStaffScope(base, staffScope) : base
}
