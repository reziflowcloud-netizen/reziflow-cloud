import { leadWhereForScope, type DataAccessScope } from '@/lib/apiScope'
import { Prisma } from '@prisma/client'
import { BulkRequestError, type BulkSelection } from '@/lib/bulkActions'
import { DEFAULT_LEAD_STATUSES } from '@/lib/leads'
import { LEAD_DATE_FIELDS, LEAD_DATE_PRESETS, LEAD_QUICK_FILTERS, matchingLeadListRows, parseLeadDateInput, type LeadListFilters } from '@/lib/leadListFilters'
import { metaAccessSql } from '@/lib/metaMessages'
import { applyEmployeeStaffScope, type ResolvedStaffScope } from '@/lib/staffScope'
import { selectionValues } from '@/lib/leadFilterSelection'

export function parseLeadFilterSelection(value: unknown, responsible = false): string[] {
  // Old clients send strings; current clients send bounded arrays. Empty means
  // unrestricted in both protocols. Never coerce objects/numbers into predicates.
  const values = typeof value === 'string' ? (value ? [value] : []) : value
  if (!Array.isArray(values) || values.length > 100
    || values.some(item => typeof item !== 'string' || !item || item.length > 2000
      || responsible && (!/^[1-9]\d{0,9}$/.test(item) || Number(item) > 2_147_483_647))
    || new Set(values).size !== values.length
    || values.reduce((size, item) => size + item.length, 0) > 8000) throw new BulkRequestError('Invalid lead filters')
  return [...values]
}

function parseLeadFilters(value: Record<string, unknown>) {
  const { dateField, datePreset, quickFilter, asOf } = value
  const now = new Date(typeof asOf === 'string' ? asOf : NaN)
  if (!LEAD_DATE_FIELDS.includes(dateField as LeadListFilters['dateField'])
    || !LEAD_DATE_PRESETS.includes(datePreset as LeadListFilters['datePreset'])
    || !LEAD_QUICK_FILTERS.includes(quickFilter as LeadListFilters['quickFilter'])
    || !Number.isFinite(now.getTime()) || now.toISOString() !== asOf) {
    throw new BulkRequestError('Invalid lead filters. Refresh the Leads page and select again.')
  }
  const filters = { dateField, datePreset, quickFilter } as LeadListFilters
  for (const key of ['status', 'source', 'interest', 'temperature'] as const) {
    filters[key] = parseLeadFilterSelection(value[key])
  }
  filters.responsible = parseLeadFilterSelection(value.responsible ?? '', true)
  for (const key of ['search', 'statusReason', 'from', 'to'] as const) {
    const field = value[key]
    if (typeof field !== 'string' || field.length > 2000 || ((key === 'from' || key === 'to') && field && !parseLeadDateInput(field))) {
      throw new BulkRequestError('Invalid lead filters')
    }
    filters[key] = field
  }
  return { filters, now }
}

export function resolveLeadBulkWhere(
  selection: BulkSelection,
  scope: DataAccessScope,
  organizationId: string,
  staffScope?: ResolvedStaffScope,
) {
  const baseWhere = leadWhereForScope(scope, organizationId)
  const accessWhere = staffScope ? applyEmployeeStaffScope(baseWhere, staffScope) : baseWhere
  const ids = selection.mode === 'ids' ? selection.ids : selection.records.map(record => record.id)
  return { AND: [accessWhere, { id: { in: ids } }] }
}

// Exact JS predicate shared with the list. Only rehydrate the confirmed IDs,
// never discover additional rows or transfer the whole tenant into the worker.
export async function assertLeadBulkFilters(
  tx: Prisma.TransactionClient, organizationId: string, userId: number, ids: string[],
  raw: Record<string, unknown>,
) {
  const { filters, now } = parseLeadFilters(raw)
  const candidates = await tx.lead.findMany({
    where: { organizationId, id: { in: ids } },
    select: {
      id: true, createdAt: true, lastContactAt: true, nextContactAt: true,
      status: true, statusReason: true, source: true, serviceInterest: true, urgency: true,
      convertedClientId: true, employeeId: true, employee: { select: { name: true } },
      firstName: true, lastName: true, fullName: true, phone: true, email: true, instagram: true,
      facebook: true, nextContactNote: true, city: true, voivodeship: true, notes: true,
    },
  })
  const [statuses, messages, unread] = await Promise.all([
    selectionValues(filters.status).length ? tx.leadStatus.findMany({
      where: { organizationId }, orderBy: [{ order: 'asc' }, { id: 'asc' }], select: { name: true },
    }) : [],
    filters.dateField === 'lastContact' && filters.datePreset !== 'all'
      ? tx.$queryRaw<{ id: string; latest: Date | null }[]>(Prisma.sql`
        SELECT l.id, (SELECT m."sentAt" FROM "LeadMessage" m
          WHERE m."leadId"=l.id AND m."organizationId"=l."organizationId"
          ORDER BY m."sentAt" DESC LIMIT 1) AS latest
        FROM "Lead" l WHERE l."organizationId"=${organizationId} AND l.id IN (${Prisma.join(ids)})
      `)
      : [],
    // Same unread predicate as the existing counter, using EXISTS rather
    // than counting the entire history. Use the same transaction snapshot.
    filters.quickFilter === 'unread' ? tx.$queryRaw<{ id: string }[]>(Prisma.sql`
      SELECT l.id FROM "Lead" l
      LEFT JOIN "MetaMessageRead" r ON r."organizationId"=l."organizationId" AND r."leadId"=l.id AND r."userId"=${userId}
      WHERE l."organizationId"=${organizationId} AND l.id IN (${Prisma.join(ids)}) AND ${metaAccessSql(userId)}
        AND EXISTS (SELECT 1 FROM "LeadMessage" m WHERE m."organizationId"=l."organizationId"
          AND m."leadId"=l.id AND m."liveReceipt">COALESCE(r."throughReceipt",0))
    `) : [],
  ])
  const unreadIds = new Set(unread.map(row => row.id))
  const latestByLead = new Map(messages.map(row => [row.id, row.latest]))
  const statusNames = (statuses.length ? statuses : DEFAULT_LEAD_STATUSES).map(({ name }) => name)
  const rows = candidates.map(lead => ({
    ...lead, lastMessageAt: latestByLead.get(lead.id), metaUnreadCount: unreadIds.has(lead.id) ? 1 : 0,
  }))
  if (matchingLeadListRows(rows, filters, statusNames, now).length !== ids.length) {
    throw new BulkRequestError('Filtered leads changed. Refresh the Leads page and select again.', 409)
  }
}
