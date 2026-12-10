// Shared by the confirmation dialog and the API. Over-limit requests are rejected as a unit.
export const BULK_MAX_RECORDS = 1000
export const BULK_BODY_LIMIT = 160 * 1024

export type BulkSnapshot = {
  staffScope: string
  selection: {
    mode: 'snapshot_v2'
    records: { id: string; updatedAt: string }[]
    filters?: Record<string, unknown>
  }
}

export function makeBulkSnapshot(
  records: readonly { id: string; updatedAt: string }[],
  staffScope: string,
  filters?: Record<string, unknown>,
): BulkSnapshot {
  return {
    staffScope,
    selection: { mode: 'snapshot_v2', records: records.map(({ id, updatedAt }) => ({ id, updatedAt })), filters },
  }
}
