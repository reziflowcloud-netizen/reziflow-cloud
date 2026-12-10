'use client'
import { useEffect, useId, useRef, useState, type FormEvent } from 'react'
import Link from 'next/link'
import { useLanguage } from '@/context/LanguageContext'
import { mosLabel, MOS_NAME_MAX, type MosEntry, type MosNames } from '@/lib/mosCatalog'
import { mosCatalogText } from '@/lib/mosCatalogI18n'
import styles from './MosCatalogSettings.module.css'

type Catalog = { entries: MosEntry[]; revision: number; organizationId: string; organizationName: string }
type Editor = { id: string | null; names: MosNames }
type Operation = { action: 'restore' } | { action: 'add'; names: MosNames }
  | { action: 'edit'; id: string; names: MosNames; hidden: boolean }
  | { action: 'move'; id: string; direction: 1 | -1 }

export default function MosCatalogSettings({ ownId, organizations, canManageAll }: {
  ownId: string; organizations: { id: string; name: string }[]; canManageAll: boolean
}) {
  const { lang, t } = useLanguage(), copy = mosCatalogText[lang]
  const [target, setTarget] = useState(canManageAll ? '' : ownId)
  const [catalog, setCatalog] = useState<Catalog | null>(null)
  const [editor, setEditor] = useState<Editor | null>(null)
  const [search, setSearch] = useState('')
  const [attempt, setAttempt] = useState(0)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const flight = useRef(false)
  const editorId = useId()
  const path = '/api/mos-document-catalog?manage=1&organizationId=' + encodeURIComponent(target)
  useEffect(() => {
    if (!target) return
    const request = new AbortController()
    fetch(path, { cache: 'no-store', signal: request.signal })
      .then(async response => {
        if (!response.ok) throw new Error(response.status === 403 ? 'forbidden' : 'failed')
        const next = await response.json()
        if (!request.signal.aborted) setCatalog(next)
      }).catch(error => { if (!request.signal.aborted) setError(error.message === 'forbidden' ? 'forbidden' : 'failed') })
    return () => request.abort()
  }, [target, path, attempt])
  const active = catalog?.organizationId === target ? catalog : null
  const query = search.trim().toLocaleLowerCase()
  const visible = (active?.entries ?? []).filter(entry => !query || [entry.value, ...Object.values(entry.names)]
    .some(value => value.toLocaleLowerCase().includes(query)))

  async function mutate(operation: Operation) {
    if (!active || flight.current) return false
    flight.current = true
    setBusy(true); setError('')
    try {
      const response = await fetch(path, {
        method: 'PATCH', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...operation, revision: active.revision }),
      })
      const result = await response.json()
      if (!response.ok) {
        setError(result.error || 'failed')
        return false
      }
      setCatalog(result)
      return true
    } catch { setError('failed'); return false }
    finally { flight.current = false; setBusy(false) }
  }

  function start(item?: MosEntry) {
    setEditor(item ? { id: item.id, names: { ...item.names } } : { id: null, names: { ru: '', uk: '', pl: '' } })
    setError('')
  }
  async function save(event: FormEvent) {
    event.preventDefault()
    if (!editor || !active) return
    const item = active.entries.find(row => row.id === editor.id)
    if (editor.id && !item) return
    if (await mutate(item ? { action: 'edit', id: item.id, names: editor.names, hidden: item.hidden }
      : { action: 'add', names: editor.names })) setEditor(null)
  }
  const errorLabel = error === 'catalog_conflict' ? copy.conflict : error === 'duplicate_document' ? copy.duplicate
    : error === 'forbidden' ? copy.permission : copy.error
  return <div className="fade-in">
    <header className="page-header"><div><h1 className="page-title">{copy.title}</h1>
      <p className="page-subtitle">{copy.intro}</p></div><Link className="btn btn-secondary" href="/settings">{t('back')}</Link></header>
    <div className={`page-body ${styles.body}`}>
      {canManageAll && <label className={styles.target}>{copy.org}
        <select className="select" aria-label={copy.org} value={target} disabled={busy || Boolean(editor)} onChange={event => {
          setTarget(event.target.value); setCatalog(null); setError(''); setSearch('')
        }}>
          <option value="">{copy.chooseOrg}</option>
          {organizations.map(org => <option key={org.id} value={org.id}>{org.name}{org.id === ownId ? ' · ' + copy.own : ''}</option>)}
        </select>
      </label>}
      {error && <div role="alert" className={styles.alert}>{errorLabel} <button type="button" className="btn btn-secondary" onClick={() => {
        setError(''); setEditor(null); setCatalog(null); setAttempt(n => n + 1)
      }}>{copy.reload}</button></div>}
      {!active && target && !error && <p role="status">{copy.loading}</p>}
      {active && <>
        <div className={styles.toolbar}>
          <div><strong>{active.organizationName}</strong> · {copy.count}: {active.entries.length}</div>
          <div className={styles.actions}>
            <button type="button" className="btn btn-secondary" disabled={busy || !!editor} onClick={() => { if (confirm(copy.confirm)) void mutate({ action: 'restore' }) }}>{copy.restore}</button>
            <button type="button" className="btn btn-primary" disabled={busy || !!editor} onClick={() => start()}>{copy.add}</button>
          </div>
        </div>
        {editor && <form className={`card ${styles.editor}`} onSubmit={save} aria-label={editor.id ? copy.edit : copy.add}>
          {(['ru','uk','pl'] as const).map(locale => <label key={locale} htmlFor={editorId + locale}>
            {locale === 'uk' ? 'UA' : locale.toUpperCase()}
            <input id={editorId + locale} className="input" autoFocus={locale === lang}
              required maxLength={MOS_NAME_MAX} disabled={busy} value={editor.names[locale]}
              onChange={event => setEditor(old => old && { ...old, names: { ...old.names, [locale]: event.target.value } })} />
          </label>)}
          <div className={styles.actions}><button type="button" className="btn btn-secondary" disabled={busy} onClick={() => setEditor(null)}>{copy.cancel}</button>
            <button className="btn btn-primary" disabled={busy || error === 'catalog_conflict'}>{copy.save}</button></div>
        </form>}
        <input className="input" type="search" aria-label={copy.search} placeholder={copy.search} value={search}
          onChange={event => setSearch(event.target.value)} />
        <ul className={styles.list}>
          {visible.map(entry => {
            const position = active.entries.indexOf(entry)
            return <li className={`card ${styles.row}`} key={entry.id}>
              <div><strong>{mosLabel(entry, lang)}</strong><small>{copy[entry.kind]}{entry.hidden ? ' · ' + copy.hidden : ''}</small></div>
              <div className={styles.actions}>
                <button type="button" className="btn btn-secondary" disabled={busy || !!editor || position === 0} title={copy.up} aria-label={copy.up} onClick={() => void mutate({ action: 'move', id: entry.id, direction: -1 })}>↑</button>
                <button type="button" className="btn btn-secondary" disabled={busy || !!editor || position === active.entries.length - 1} title={copy.down} aria-label={copy.down} onClick={() => void mutate({ action: 'move', id: entry.id, direction: 1 })}>↓</button>
                <button type="button" className="btn btn-secondary" disabled={busy || !!editor} onClick={() => void mutate({ action: 'edit', id: entry.id, names: entry.names, hidden: !entry.hidden })}>{entry.hidden ? copy.show : copy.hide}</button>
                <button type="button" className="btn btn-secondary" disabled={busy || !!editor} onClick={() => start(entry)}>{copy.edit}</button>
              </div>
            </li>
          })}
        </ul>
      </>}
    </div>
  </div>
}
