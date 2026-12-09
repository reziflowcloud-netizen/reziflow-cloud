export const CASE_LIST_COLUMNS = [
  { key: 'client', label: 'client' },
  { key: 'status', label: 'status' },
  { key: 'service', label: 'service' },
  { key: 'responsible', label: 'responsible' },
  { key: 'value', label: 'cost' },
  { key: 'debt', label: 'debt_col' },
  { key: 'date', label: 'created' },
  { key: 'filingDate', label: 'filing_date' },
] as const

export type CaseColumn = typeof CASE_LIST_COLUMNS[number]['key']

export function cleanCaseColumns(value: unknown): CaseColumn[] {
  return CASE_LIST_COLUMNS.filter(({ key }) =>
    key === 'client' || !Array.isArray(value) || value.includes(key),
  ).map(({ key }) => key)
}

export function compareFilingDates(a: string | null, b: string | null, direction: 'asc' | 'desc') {
  const left = a?.slice(0, 10)
  const right = b?.slice(0, 10)
  if (!left) return right ? 1 : 0
  if (!right) return -1
  const order = left.localeCompare(right)
  return direction === 'asc' ? order : -order
}

export function formatFilingDate(value: string | null, locale: string) {
  return value
    ? new Date(value).toLocaleDateString(locale, { timeZone: 'UTC' })
    : '—'
}
