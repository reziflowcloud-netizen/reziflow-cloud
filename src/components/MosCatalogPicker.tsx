'use client'
import { useLanguage } from '@/context/LanguageContext'
import { mosLabel, type MosEntry } from '@/lib/mosCatalog'
import { mosCatalogText } from '@/lib/mosCatalogI18n'

export default function MosCatalogPicker({ entries, onPick, disabled }: {
  entries: readonly MosEntry[]; onPick: (value: string) => void; disabled?: boolean
}) {
  const { lang } = useLanguage()
  const label = mosCatalogText[lang].pick
  const choices = entries.filter(row => !row.hidden)
  if (!choices.length) return null
  return <select className="select" aria-label={label} value="" disabled={disabled}
    style={{ maxWidth: '100%', minWidth: 0 }}
    onChange={event => {
      const item = choices.find(row => row.id === event.target.value)
      if (item) onPick(item.value)
    }}>
    <option value="">{label}</option>
    {choices.map(row => <option key={row.id} value={row.id}>{mosLabel(row, lang)}</option>)}
  </select>
}
