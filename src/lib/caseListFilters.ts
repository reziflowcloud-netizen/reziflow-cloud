import { isActiveCaseStatus, isArchiveCaseStatus } from './caseI18n.ts'

const unchanged = (value: string) => value

export function caseMatchesStatus(caseStatus: string, filterStatus: string, resolve = unchanged) {
  return isArchiveCaseStatus(filterStatus) ? isArchiveCaseStatus(caseStatus) : resolve(caseStatus) === resolve(filterStatus)
}

export function matchesCaseList(row: {
  status: string
  contractSigned: boolean
  totalPaid: number
  totalValue: number
  client?: { firstName?: string | null; lastName?: string | null; phone?: string | null } | null
  employee?: { name: string } | null
}, filters: { activeFilter: string; search: string }, resolve = unchanged) {
  const { activeFilter, search } = filters
  if (activeFilter === 'active') {
    if (!isActiveCaseStatus(row.status)) return false
  } else if (activeFilter === 'no_pay') {
    if (!row.contractSigned || row.totalPaid !== 0 || !(row.totalValue > 0)) return false
  } else if (activeFilter && activeFilter !== 'all' && activeFilter !== 'Все' && !caseMatchesStatus(row.status, activeFilter, resolve)) {
    return false
  }
  const query = search.toLowerCase()
  return !query || [row.client?.firstName, row.client?.lastName, row.client?.phone, row.employee?.name]
    .some(value => String(value || '').toLowerCase().includes(query))
}
