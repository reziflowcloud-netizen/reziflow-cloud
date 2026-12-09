import { leadWhereForScope, type DataAccessScope } from '@/lib/apiScope'
import { BulkRequestError, type BulkSelection } from '@/lib/bulkActions'
import { DEFAULT_LEAD_STATUSES } from '@/lib/leads'
import { latestLeadMessages } from '@/lib/leadListContacts'
import { LEAD_DATE_FIELDS, LEAD_DATE_PRESETS, LEAD_QUICK_FILTERS, matchingLeadListRows, parseLeadDateInput, type LeadListFilters } from '@/lib/leadListFilters'
import { currentMetaUser, metaUnreadCounts } from '@/lib/metaMessages'
import { prisma } from '@/lib/prisma'
import { applyEmployeeStaffScope, type ResolvedStaffScope } from '@/lib/staffScope'

function parseLeadFilters(value: Record<string, unknown>) {
  const { dateField, datePreset, quickFilter, asOf } = value
  const now = new Date(typeof asOf === 'string' ? asOf : NaN)
  if (!LEAD_DATE_FIELDS.includes(dateField as LeadListFilters['dateField'])
    || !LEAD_DATE_PRESETS.includes(datePreset as LeadListFilters['datePreset'])
    || !LEAD_QUICK_FILTERS.includes(quickFilter as LeadListFilters['quickFilter'])
    || !Number.isFinite(now.getTime())) {
    throw new BulkRequestError('Invalid lead filters. Refresh the Leads page and select again.')
  }
  const filters = { dateField, datePreset, quickFilter } as LeadListFilters
  for (const key of ['search', 'status', 'statusReason', 'source', 'interest', 'temperature', 'from', 'to'] as const) {
    const field = value[key]
    if (typeof field !== 'string' || ((key === 'from' || key === 'to') && field && !parseLeadDateInput(field))) {
      throw new BulkRequestError('Invalid lead filters')
    }
    filters[key] = field
  }
  return { filters, now }
}

export async function resolveLeadBulkWhere(
  selection: BulkSelection,
  scope: DataAccessScope,
  organizationId: string,
  user: unknown,
  staffScope?: ResolvedStaffScope,
) {
  const baseWhere = leadWhereForScope(scope, organizationId)
  const accessWhere = staffScope ? applyEmployeeStaffScope(baseWhere, staffScope) : baseWhere
  if (selection.mode === 'ids') return { AND: [accessWhere, { id: { in: selection.ids } }] }

  if (!selection.expectedIds?.length) throw new BulkRequestError('Refresh the Leads page and select again.', 409)
  const { filters, now } = parseLeadFilters(selection.filters)
  const candidates = await prisma.lead.findMany({
    where: { AND: [accessWhere, { id: { notIn: selection.excludedIds } }] },
    select: {
      id: true, createdAt: true, lastContactAt: true, nextContactAt: true,
      status: true, statusReason: true, source: true, serviceInterest: true, urgency: true,
      convertedClientId: true, employee: { select: { name: true } },
      firstName: true, lastName: true, fullName: true, phone: true, email: true, instagram: true,
      facebook: true, nextContactNote: true, city: true, voivodeship: true, notes: true,
    },
  })
  const ids = candidates.map(lead => lead.id)
  const current = filters.quickFilter === 'unread' ? await currentMetaUser(user) : null
  const [statuses, messages, unread] = await Promise.all([
    filters.status ? prisma.leadStatus.findMany({
      where: { organizationId }, orderBy: [{ order: 'asc' }, { id: 'asc' }], select: { name: true },
    }) : [],
    filters.dateField === 'lastContact' && filters.datePreset !== 'all'
      ? latestLeadMessages(organizationId, ids)
      : new Map<string, Date | null>(),
    current ? metaUnreadCounts(current, ids) : new Map<string, number>(),
  ])
  const statusNames = (statuses.length ? statuses : DEFAULT_LEAD_STATUSES).map(({ name }) => name)
  const rows = candidates.map(lead => ({
    ...lead, lastMessageAt: messages.get(lead.id), metaUnreadCount: unread.get(lead.id) ?? 0,
  }))
  const matchingIds = matchingLeadListRows(rows, filters, statusNames, now).map(lead => lead.id)
  const expected = new Set(selection.expectedIds)
  if (matchingIds.length !== expected.size || matchingIds.some(id => !expected.has(id))) {
    throw new BulkRequestError('Filtered leads changed. Refresh the Leads page and select again.', 409)
  }
  return { AND: [accessWhere, { id: { in: matchingIds } }] }
}
