'use client'
import { useEffect, useRef, useState } from 'react'
import { toggleLeadSelection } from '@/lib/leadFilterSelection'
import styles from './MultiSelectFilter.module.css'

type Props = {
  label: string
  options: { value: string; label: string }[]
  value: string[]
  onChange: (value: string[]) => void
  lang: 'ru' | 'uk' | 'pl'
  className?: string
}
export default function MultiSelectFilter({ label, options, value, onChange, lang, className = '' }: Props) {
  const [open, setOpen] = useState(false)
  const root = useRef<HTMLDivElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const reset = { ru: 'Сбросить', uk: 'Скинути', pl: 'Wyczyść' }[lang]
  useEffect(() => {
    if (!open) return
    const outside = (event: PointerEvent) => { if (!root.current?.contains(event.target as Node)) setOpen(false) }
    document.addEventListener('pointerdown', outside)
    return () => document.removeEventListener('pointerdown', outside)
  }, [open])
  const known = new Set(options.map(option => option.value))
  const choices = [...options, ...value.filter(item => !known.has(item)).map(item => ({ value: item, label: item }))]
  return <div ref={root} className={`${styles.root} ${className}`} onKeyDown={event => {
    if (event.key === 'Escape' && open) { event.stopPropagation(); setOpen(false); trigger.current?.focus() }
  }}>
    <button ref={trigger} type="button" className={`select ${styles.trigger}`} aria-label={label} aria-expanded={open} onClick={() => setOpen(current => !current)}>
      <span title={label}>{label}</span>{value.length > 0 && <span className={styles.count}>({value.length})</span>}<span aria-hidden="true">▾</span>
    </button>
    {open && <div className={styles.panel} role="group" aria-label={label}>
      <button type="button" className={styles.reset} disabled={!value.length} onClick={() => onChange([])}>{reset}</button>
      <div className={styles.options}>
        {choices.map(option => <label key={option.value} className={styles.option}>
          <input type="checkbox" checked={value.includes(option.value)} onChange={() => onChange(toggleLeadSelection(value, option.value))} />
          <span>{option.label}</span>
        </label>)}
      </div>
    </div>}
  </div>
}
