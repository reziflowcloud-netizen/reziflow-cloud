import type { Lang } from '@/lib/translations'

const CASE_STATUS_TRANSLATIONS: Record<Lang, Record<string, string>> = {
  ru: {
    'Новый': 'Новый',
    'В работе': 'В работе',
    'Ожидание документов': 'Ожидание документов',
    'Решение получено': 'Решение получено',
    'Архив': 'Архив',
    'Отказ': 'Отказ',
  },
  uk: {
    'Новый': 'Новий',
    'В работе': 'У роботі',
    'Ожидание документов': 'Очікування документів',
    'Решение получено': 'Рішення отримано',
    'Архив': 'Архів',
    'Отказ': 'Відмова',
  },
  pl: {
    'Новый': 'Nowa',
    'В работе': 'W toku',
    'Ожидание документов': 'Oczekiwanie na dokumenty',
    'Решение получено': 'Decyzja otrzymana',
    'Архив': 'Archiwum',
    'Отказ': 'Odmowa',
  },
}

// Resolve legacy translations only when the tenant has one unambiguous target.
// Explicitly configured statuses always remain separate, even with identical labels.
export function caseStatusResolver(statuses: readonly { name: string }[]) {
  const names = new Set(statuses.map(status => status.name))
  const aliases = new Map<string, string>()
  for (const key of Object.keys(CASE_STATUS_TRANSLATIONS.ru)) {
    const variants = Object.values(CASE_STATUS_TRANSLATIONS).map(labels => labels[key])
    const configured = [...names].filter(name => variants.includes(name.trim()))
    if (configured.length === 1) {
      for (const variant of variants) aliases.set(variant, configured[0])
    }
  }
  return (value: string) => names.has(value) ? value : aliases.get(value.trim()) ?? value
}

export function caseStatusLabel(lang: Lang, name?: string | null) {
  const value = String(name || '')
  return CASE_STATUS_TRANSLATIONS[lang]?.[value] || CASE_STATUS_TRANSLATIONS.ru[value] || value
}

export function isArchiveCaseStatus(name?: string | null) {
  const value = String(name || '').trim().toLowerCase()
  return value.includes('архив')
    || value.includes('архів')
    || value.includes('archive')
    || value.includes('archiw')
}

export function isClosedCaseStatus(name?: string | null) {
  const value = String(name || '').trim().toLowerCase()
  return isArchiveCaseStatus(name)
    || value.includes('отказ')
    || value.includes('відмова')
    || value.includes('odmowa')
    || value.includes('refusal')
    || value.includes('rejected')
    || value.includes('закрыт')
    || value.includes('закрит')
    || value.includes('closed')
    || value.includes('zamkni')
}

export function isActiveCaseStatus(name?: string | null) {
  return !isClosedCaseStatus(name)
}
