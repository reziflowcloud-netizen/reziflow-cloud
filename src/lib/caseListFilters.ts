import { isActiveCaseStatus, isArchiveCaseStatus } from './caseI18n.ts'

export function caseMatchesStatus(caseStatus: string, filterStatus: string) {
  return isArchiveCaseStatus(filterStatus) ? isArchiveCaseStatus(caseStatus) : caseStatus === filterStatus
}

export function matchesCaseList(row: {
  status: string
  contractSigned: boolean
  totalPaid: number
  totalValue: number
  client?: { firstName?: string | null; lastName?: string | null; phone?: string | null } | null
  employee?: { name: string } | null
}, filters: { activeFilter: string; search: string }) {
  const { activeFilter, search } = filters
  if (activeFilter === 'active') {
    if (!isActiveCaseStatus(row.status)) return false
  } else if (activeFilter === 'no_pay') {
    if (!row.contractSigned || row.totalPaid !== 0 || !(row.totalValue > 0)) return false
  } else if (activeFilter && activeFilter !== 'all' && activeFilter !== 'Все' && !caseMatchesStatus(row.status, activeFilter)) {
    return false
  }
  const query = search.toLowerCase()
  return !query || [row.client?.firstName, row.client?.lastName, row.client?.phone, row.employee?.name]
    .some(value => String(value || '').toLowerCase().includes(query))
}
