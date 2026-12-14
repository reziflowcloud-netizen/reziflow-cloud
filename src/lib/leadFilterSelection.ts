export type LeadFilterSelection = string | readonly string[]

export function selectionValues(value: LeadFilterSelection): string[] {
  return Array.from(new Set((typeof value === 'string' ? [value] : value).filter(Boolean)))
}
// Repeated query keys preserve literal commas in organization-defined names.
// The same parser accepts all existing single-value links.
export function readLeadSelection(params: URLSearchParams, key: string) {
  return selectionValues(params.getAll(key))
}
export function writeLeadSelection(params: URLSearchParams, key: string, values: readonly string[]) {
  params.delete(key)
  for (const value of selectionValues(values)) params.append(key, value)
}
export function toggleLeadSelection(values: readonly string[], value: string) {
  return values.includes(value) ? values.filter(item => item !== value) : [...values, value]
}
export function matchesLeadSelection(values: LeadFilterSelection, value: string | null | undefined) {
  const selected = selectionValues(values)
  return !selected.length || selected.includes(value || '')
}
