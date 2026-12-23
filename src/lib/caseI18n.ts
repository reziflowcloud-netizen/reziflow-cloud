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

export const CASE_ARCHIVE_MARKERS = ['архив','архів','archive','archiw'] as const
export const CASE_CLOSED_MARKERS = [...CASE_ARCHIVE_MARKERS,'отказ','відмова','odmowa','refusal','rejected','закрыт','закрит','closed','zamkni'] as const
export function isArchiveCaseStatus(name?: string | null) {
  const value = String(name || '').trim().toLowerCase()
  return CASE_ARCHIVE_MARKERS.some(marker=>value.includes(marker))
}

export function isClosedCaseStatus(name?: string | null) {
  const value = String(name || '').trim().toLowerCase()
  return CASE_CLOSED_MARKERS.some(marker=>value.includes(marker))
}

export function isActiveCaseStatus(name?: string | null) {
  return !isClosedCaseStatus(name)
}
