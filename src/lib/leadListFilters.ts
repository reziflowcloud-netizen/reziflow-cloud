import { leadDisplayName } from './leads.ts'
import { warsawDateTimeLocal, warsawTimestamp } from './warsawDateTime.ts'
import { matchesLeadSelection, type LeadFilterSelection } from './leadFilterSelection.ts'

export const LEAD_DATE_FIELDS = ['createdAt', 'lastContact'] as const
export type LeadDateField = typeof LEAD_DATE_FIELDS[number]
export const LEAD_DATE_PRESETS = ['all', 'today', 'last7', 'last30', 'this_month', 'last_month', 'custom'] as const
export type LeadDatePreset = typeof LEAD_DATE_PRESETS[number]
export const LEAD_QUICK_FILTERS = ['all', 'today', 'overdue', 'unassigned', 'no_next_contact', 'unread'] as const
export type LeadQuickFilter = typeof LEAD_QUICK_FILTERS[number]
export const LEAD_NO_REASON = '__legalhub_no_reason__'
type DateValue = string | Date | null

export type LeadListFilters = {
  search: string
  status: LeadFilterSelection
  statusReason: string
  source: LeadFilterSelection
  interest: LeadFilterSelection
  temperature: LeadFilterSelection
  responsible?: LeadFilterSelection
  quickFilter: LeadQuickFilter
  dateField: LeadDateField
  datePreset: LeadDatePreset
  from: string
  to: string
}

export function parseLeadDateInput(value: unknown) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return ''
  const date = new Date(`${value}T00:00:00Z`)
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value ? value : ''
}

export function latestLeadContactAt(lead: {
  lastContactAt?: DateValue
  lastMessageAt?: DateValue
  lastInteractionAt?: DateValue
}) {
  let latest: Date | null = null
  for (const value of [lead.lastInteractionAt, lead.lastMessageAt, lead.lastContactAt]) {
    if (!value) continue
    const date = new Date(value)
    if (Number.isFinite(date.getTime()) && (!latest || date > latest)) latest = date
  }
  return latest
}

function shiftCalendarDate(day: string, days: number, months = 0) {
  const date = new Date(`${day}T00:00:00Z`)
  if (months) date.setUTCMonth(date.getUTCMonth() + months)
  date.setUTCDate(date.getUTCDate() + days)
  return date.toISOString().slice(0, 10)
}

export function leadPeriodRange(preset: LeadDatePreset, from: string, to: string, now: Date) {
  if (preset === 'all') return null
  const today = warsawDateTimeLocal(now).slice(0, 10)
  if (preset === 'today') {
    from = today
    to = today
  } else if (preset === 'last7' || preset === 'last30') {
    from = shiftCalendarDate(today, preset === 'last7' ? -6 : -29)
    to = today
  } else if (preset === 'this_month' || preset === 'last_month') {
    const first = `${today.slice(0, 7)}-01`
    from = shiftCalendarDate(first, 0, preset === 'last_month' ? -1 : 0)
    to = shiftCalendarDate(first, -1, preset === 'last_month' ? 0 : 1)
  } else {
    from = parseLeadDateInput(from)
    to = parseLeadDateInput(to)
    if (!from && !to) return null
    if (from && to && from > to) [from, to] = [to, from]
  }
  return {
    start: from ? warsawTimestamp(`${from}T00:00:00`) : -Infinity,
    end: to ? warsawTimestamp(`${shiftCalendarDate(to, 1)}T00:00:00`) : Infinity,
  }
}

export function isConvertedLead(lead: { status?: string | null; convertedClientId?: string | null }) {
  const status = lead.status?.toLowerCase() || ''
  return Boolean(lead.convertedClientId) || ['клиент', 'клієнт', 'client', 'klient'].some(word => status.includes(word))
}

export function leadStatusForList(value: string | null | undefined, names: readonly string[], fallback: string) {
  const status = value?.trim() || ''
  return names.includes(status) ? status : fallback
}

export function matchingLeadListRows<T extends {
  createdAt: DateValue
  lastContactAt?: DateValue
  lastMessageAt?: DateValue
  lastInteractionAt?: DateValue
  nextContactAt?: DateValue
  status?: string | null
  statusReason?: string | null
  source?: string | null
  serviceInterest?: string | null
  urgency?: string | null
  convertedClientId?: string | null
  fullName?: string | null
  metaUnreadCount?: number
  employee?: { name: string } | null
  employeeId?: number | null
  firstName?: string | null
  lastName?: string | null
  phone?: string | null
  email?: string | null
  instagram?: string | null
  facebook?: string | null
  nextContactNote?: string | null
  city?: string | null
  voivodeship?: string | null
  notes?: string | null
}>(leads: readonly T[], filters: LeadListFilters, statuses: readonly string[], now: Date) {
  const range = leadPeriodRange(filters.datePreset, filters.from, filters.to, now)
  const today = filters.quickFilter === 'today' ? leadPeriodRange('today', '', '', now) : null
  const search = filters.search.trim().toLowerCase()

  return leads.filter(lead => {
    if (!matchesLeadSelection(filters.status, leadStatusForList(lead.status, statuses, statuses[0]))) return false
    if (filters.statusReason === LEAD_NO_REASON ? Boolean(lead.statusReason) : filters.statusReason && lead.statusReason !== filters.statusReason) return false
    if (!matchesLeadSelection(filters.source, lead.source)) return false
    if (!matchesLeadSelection(filters.interest, lead.serviceInterest?.trim())) return false
    if (!matchesLeadSelection(filters.temperature, lead.urgency)) return false
    if (!matchesLeadSelection(filters.responsible || [], lead.employeeId == null ? '' : String(lead.employeeId))) return false
    if (range) {
      const date = filters.dateField === 'lastContact' ? latestLeadContactAt(lead) : lead.createdAt
      if (!date) return false
      const time = new Date(date).getTime()
      if (!(time >= range.start && time < range.end)) return false
    }

    const quick = filters.quickFilter
    if (quick === 'unread' && !(Number(lead.metaUnreadCount) > 0)) return false
    if (quick !== 'all' && quick !== 'unread' && isConvertedLead(lead)) return false
    if (today || quick === 'overdue') {
      if (!lead.nextContactAt) return false
      const time = new Date(lead.nextContactAt).getTime()
      if (today && !(time >= today.start && time < today.end)) return false
      if (quick === 'overdue' && !(time < now.getTime())) return false
    }
    if (quick === 'unassigned' && lead.employee?.name) return false
    if (quick === 'no_next_contact' && lead.nextContactAt) return false

    return !search || [
      leadDisplayName(lead), lead.firstName, lead.lastName, lead.phone, lead.email, lead.instagram,
      lead.facebook, lead.serviceInterest, lead.nextContactNote, lead.city, lead.voivodeship, lead.notes,
      lead.employee?.name,
    ].some(value => value?.toLowerCase().includes(search))
  })
}
