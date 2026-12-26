'use client'
import NotificationBell from '@/components/NotificationBell'
import { useScreenRefresh, markScreenFetched } from '@/hooks/useScreenRefresh'
import { freshJson } from '@/lib/screenRefresh'
import { useState, useEffect, useRef, useSyncExternalStore } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { useLanguage } from '@/context/LanguageContext'
import { caseStatusLabel, isActiveCaseStatus, isClosedCaseStatus } from '@/lib/caseI18n'
import TutorialVideoButton from '@/components/TutorialVideoButton'
import ClientsMobile from './ClientsMobile'
import { useClientMobileAccess } from './ClientMobileAccessContext'

const mobileQuery = '(max-width: 768px)'
function subscribeLayout(onChange: () => void) {
  const media = window.matchMedia(mobileQuery)
  media.addEventListener('change', onChange)
  return () => media.removeEventListener('change', onChange)
}
const mobileLayout = () => window.matchMedia(mobileQuery).matches
const serverLayout = () => false

const STATUS_COLORS: Record<string, { bg: string; color: string }> = {
  'Новый':               { bg: '#eff6ff', color: '#1d4ed8' },
  'В работе':            { bg: '#fef3c7', color: '#92400e' },
  'Ожидание документов': { bg: '#ede9fe', color: '#5b21b6' },
  'Решение получено':    { bg: '#dcfce7', color: '#14532d' },
  'Архив':               { bg: '#f3f4f6', color: '#374151' },
  'Отказ':               { bg: '#fef2f2', color: '#991b1b' },
}
const LOCALES = { ru: 'ru-RU', uk: 'uk-UA', pl: 'pl-PL' } as const

const ALL_COLUMNS = [
  { key: 'name',        labelKey: 'name_and_lastname',   always: true },
  { key: 'phone',       labelKey: 'phone' },
  { key: 'responsible', labelKey: 'responsible' },
  { key: 'email',       labelKey: 'email' },
  { key: 'pesel',       labelKey: 'pesel' },
  { key: 'citizenship', labelKey: 'citizenship' },
  { key: 'birthDate',   labelKey: 'birth_date' },
  { key: 'cases',       labelKey: 'cases_title' },
]
const DEFAULT_VISIBLE_COLUMNS = ['name','phone','responsible','pesel','citizenship','birthDate','cases']
const COLUMN_KEYS = ALL_COLUMNS.map(col => col.key)

type SortKey = 'name' | 'responsible' | 'cases' | 'birthDate' | 'date'
type SortDir = 'asc' | 'desc'

export default function ClientsPage() {
  const { lang, t } = useLanguage()
  const { restrictedAccess } = useClientMobileAccess()
  const router = useRouter()
  const [clients, setClients] = useState<any[]>([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState(false)
  // Keep the headers and controls mounted but render each client only once.
  const mobile = useSyncExternalStore(subscribeLayout, mobileLayout, serverLayout)
  const [search, setSearch] = useState('')
  const [sortKey, setSortKey] = useState<SortKey>('date')
  const [sortDir, setSortDir] = useState<SortDir>('desc')
  const [visibleCols, setVisibleCols] = useState<string[]>(DEFAULT_VISIBLE_COLUMNS)
  const [preferencesReady, setPreferencesReady] = useState(false)
  const [showColMenu, setShowColMenu] = useState(false)
  const colMenuRef = useRef<HTMLDivElement>(null)

  useScreenRefresh(async () => {
    const data = await freshJson('/api/clients?view=list&compact=1')
    setClients(Array.isArray(data) ? data : [])
    setLoadError(false)
  })
  useEffect(() => {
    fetch('/api/clients?view=list&compact=1')
      .then(r => {
        if (!r.ok) throw new Error('Failed to load clients')
        return r.json()
      })
      .then(data => {
        setClients(Array.isArray(data) ? data : [])
        markScreenFetched()
        setLoadError(false)
        setLoading(false)
      })
      .catch(() => {
        setLoadError(true)
        setLoading(false)
      })
    fetch('/api/user-preferences').then(r => r.ok ? r.json() : {}).then((data: any) => {
      if (Array.isArray(data.clientColumns)) {
        const next = data.clientColumns.filter((key: string) => COLUMN_KEYS.includes(key))
        setVisibleCols(next.includes('name') ? next : ['name', ...next])
      }
      setPreferencesReady(true)
    }).catch(() => setPreferencesReady(true))
  }, [])

  // Закрытие меню колонок при клике вне
  useEffect(() => {
    function handler(e: MouseEvent) {
      if (colMenuRef.current && !colMenuRef.current.contains(e.target as Node)) setShowColMenu(false)
    }
    document.addEventListener('mousedown', handler)
    return () => document.removeEventListener('mousedown', handler)
  }, [])

  function toggleSort(key: SortKey) {
    if (sortKey === key) setSortDir(d => d === 'asc' ? 'desc' : 'asc')
    else { setSortKey(key); setSortDir('asc') }
  }

  function toggleCol(key: string) {
    setVisibleCols(prev => {
      const next = prev.includes(key) ? prev.filter(k => k !== key) : [...prev, key]
      if (preferencesReady) {
        fetch('/api/user-preferences', {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ clientColumns: next }),
        }).catch(() => {})
      }
      return next
    })
  }

  const SortIcon = ({ k }: { k: SortKey }) => (
    <span style={{ marginLeft: 4, opacity: sortKey === k ? 1 : 0.3, fontSize: 11 }}>
      {sortKey === k ? (sortDir === 'asc' ? '↑' : '↓') : '↕'}
    </span>
  )
  const responsibleName = (record: any) => record?.assignedTo?.name || record?.assignedTo?.email || ''

  const filtered = clients
    .filter(c => `${c.firstName} ${c.lastName} ${c.phone||''} ${c.email||''} ${c.pesel||''} ${c.citizenship||''} ${c.branch||''} ${responsibleName(c)}`.toLowerCase().includes(search.toLowerCase()))
    .sort((a, b) => {
      let va: any, vb: any
      if (sortKey === 'name') { va = `${a.firstName} ${a.lastName}`; vb = `${b.firstName} ${b.lastName}` }
      else if (sortKey === 'responsible') { va = responsibleName(a); vb = responsibleName(b) }
      else if (sortKey === 'cases') { va = a.cases?.length || 0; vb = b.cases?.length || 0 }
      else if (sortKey === 'birthDate') { va = a.birthDate || ''; vb = b.birthDate || '' }
      else { va = new Date(a.createdAt).getTime(); vb = new Date(b.createdAt).getTime() }
      if (va < vb) return sortDir === 'asc' ? -1 : 1
      if (va > vb) return sortDir === 'asc' ? 1 : -1
      return 0
    })

  const activeColCount = visibleCols.length
  const totalColCount = ALL_COLUMNS.length

  return (
    <div className="fade-in clients-page">
      <style suppressHydrationWarning>{`
        @media (max-width: 768px) {
          .clients-page .client-desktop-presentation {
            display: none !important;
          }
        }
      `}</style>
      <ClientsMobile
        clients={clients}
        filteredClients={mobile ? filtered : []}
        loading={loading}
        loadError={loadError}
        search={search}
        setSearch={setSearch}
        restrictedAccess={restrictedAccess}
      />
      <div className="page-header client-desktop-presentation">
        <div>
          <div className="page-title">{t('clients_title')}</div>
          <div className="page-subtitle">{t('total')}: {clients.length}</div>
        </div>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          <TutorialVideoButton videoKey="clients" />
          <Link href="/clients/new" className="btn btn-primary">{t('add_client')}</Link>
        </div>
      <NotificationBell /></div>
      <div className="page-body client-desktop-presentation">
        {/* Поиск и колонки */}
        <div style={{ display: 'flex', gap: 10, marginBottom: 16, alignItems: 'center' }}>
          <input
            className="input"
            placeholder={`🔍 ${t('search_clients_full')}`}
            value={search}
            onChange={e => setSearch(e.target.value)}
            style={{ maxWidth: 460 }}
          />
          {/* Переключатель колонок */}
          <div ref={colMenuRef} style={{ position: 'relative', marginLeft: 'auto' }}>
            <button
              onClick={() => setShowColMenu(v => !v)}
              className="btn btn-secondary"
              style={{ display: 'flex', alignItems: 'center', gap: 7 }}
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><line x1="8" y1="6" x2="21" y2="6"/><line x1="8" y1="12" x2="21" y2="12"/><line x1="8" y1="18" x2="21" y2="18"/><line x1="3" y1="6" x2="3.01" y2="6"/><line x1="3" y1="12" x2="3.01" y2="12"/><line x1="3" y1="18" x2="3.01" y2="18"/></svg>
              {t('columns')} <span style={{ background: 'var(--brand)', color: 'white', borderRadius: 10, padding: '0 6px', fontSize: 11, fontWeight: 700 }}>{activeColCount}/{totalColCount}</span>
            </button>
            {showColMenu && (
              <div style={{
                position: 'absolute', top: '100%', right: 0, marginTop: 4,
                background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 10,
                boxShadow: 'var(--shadow-md)', zIndex: 50, minWidth: 200, padding: '8px 0'
              }}>
                <div style={{ padding: '6px 14px 8px', fontSize: 11, fontWeight: 700, color: 'var(--muted)', textTransform: 'uppercase', letterSpacing: '0.06em' }}>
                  {t('visible_columns')}
                </div>
                {ALL_COLUMNS.map(col => (
                  <div
                    key={col.key}
                    onClick={() => !col.always && toggleCol(col.key)}
                    style={{
                      display: 'flex', alignItems: 'center', gap: 10,
                      padding: '8px 14px', cursor: col.always ? 'default' : 'pointer',
                      opacity: col.always ? 0.5 : 1,
                      transition: 'background 0.1s',
                    }}
                    onMouseEnter={e => { if (!col.always) e.currentTarget.style.background = 'var(--bg)' }}
                    onMouseLeave={e => { e.currentTarget.style.background = 'transparent' }}
                  >
                    <div style={{
                      width: 18, height: 18, borderRadius: 4, border: '2px solid',
                      borderColor: visibleCols.includes(col.key) ? 'var(--brand)' : 'var(--border)',
                      background: visibleCols.includes(col.key) ? 'var(--brand)' : 'transparent',
                      display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0,
                    }}>
                      {visibleCols.includes(col.key) && <span style={{ color: 'white', fontSize: 12, lineHeight: 1 }}>✓</span>}
                    </div>
                    <span style={{ fontSize: 13 }}>{t(col.labelKey)}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Таблица */}
        <div className="table-container">
          <div className="table-scroll">
            <table className="table">
              <thead>
                <tr>
                  {visibleCols.includes('name') && (
                    <th onClick={() => toggleSort('name')} style={{ cursor: 'pointer', userSelect: 'none', minWidth: 180 }}>
                      {t('name_and_lastname')} <SortIcon k="name" />
                    </th>
                  )}
                  {visibleCols.includes('phone') && <th style={{ minWidth: 130 }}>{t('phone')}</th>}
                  {visibleCols.includes('responsible') && (
                    <th onClick={() => toggleSort('responsible')} style={{ cursor: 'pointer', userSelect: 'none', minWidth: 150 }}>
                      {t('responsible')} <SortIcon k="responsible" />
                    </th>
                  )}
                  {visibleCols.includes('email') && <th style={{ minWidth: 180 }}>E-mail</th>}
                  {visibleCols.includes('pesel') && <th style={{ minWidth: 120 }}>PESEL</th>}
                  {visibleCols.includes('citizenship') && <th style={{ minWidth: 120 }}>{t('citizenship')}</th>}
                  {visibleCols.includes('birthDate') && (
                    <th onClick={() => toggleSort('birthDate')} style={{ cursor: 'pointer', userSelect: 'none', minWidth: 130 }}>
                      {t('birth_date')} <SortIcon k="birthDate" />
                    </th>
                  )}
                  {visibleCols.includes('cases') && (
                    <th onClick={() => toggleSort('cases')} style={{ cursor: 'pointer', userSelect: 'none', minWidth: 60 }}>
                      {t('cases_title')} <SortIcon k="cases" />
                    </th>
                  )}
                  <th style={{ width: 40 }}></th>
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  <tr><td colSpan={10} style={{ textAlign: 'center', padding: 32, color: 'var(--muted)' }}>{t('loading')}</td></tr>
                ) : filtered.length === 0 ? (
                  <tr><td colSpan={10} style={{ textAlign: 'center', padding: 40, color: 'var(--muted)' }}>
                    <div style={{ fontSize: 32, marginBottom: 8 }}>👥</div>
                    <div>{search ? t('not_found') : t('no_clients')}</div>
                    {!search && <Link href="/clients/new" className="btn btn-primary" style={{ display: 'inline-flex', marginTop: 12 }}>{t('add_client')}</Link>}
                  </td></tr>
                ) : mobile ? null : filtered.map(client => {
                  const cases: any[] = client.cases || []
                  const activeCases = cases.filter((c: any) => isActiveCaseStatus(c.status))
                  return (
                    <tr key={client.id} onClick={() => router.push(`/clients/${client.id}`)} style={{ cursor: 'pointer' }}>
                      {visibleCols.includes('name') && (
                        <td>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                            <div className="avatar" style={{ width: 32, height: 32, fontSize: 12, flexShrink: 0 }}>
                              {client.firstName[0]}{client.lastName[0]}
                            </div>
                            <div>
                              <div style={{ fontWeight: 600, fontSize: 13 }}>{client.firstName} {client.lastName}</div>
                              {client.phone && <div style={{ fontSize: 11, color: 'var(--muted)' }}>{client.phone}</div>}
                            </div>
                          </div>
                        </td>
                      )}
                      {visibleCols.includes('phone') && <td style={{ fontSize: 13 }}>{client.phone || '—'}</td>}
                      {visibleCols.includes('responsible') && (
                        <td style={{ fontSize: 13, color: responsibleName(client) ? 'var(--text)' : 'var(--muted)' }}>
                          {responsibleName(client) || '—'}
                        </td>
                      )}
                      {visibleCols.includes('email') && <td style={{ fontSize: 12, color: 'var(--muted)' }}>{client.email || '—'}</td>}
                      {visibleCols.includes('pesel') && <td style={{ fontFamily: 'monospace', fontSize: 12 }}>{client.pesel || '—'}</td>}
                      {visibleCols.includes('citizenship') && <td style={{ fontSize: 13 }}>{client.citizenship || '—'}</td>}
                      {visibleCols.includes('birthDate') && (
                        <td style={{ fontSize: 13 }}>
                          {client.birthDate ? new Date(client.birthDate).toLocaleDateString(LOCALES[lang]) : '—'}
                        </td>
                      )}
                      {visibleCols.includes('cases') && (
                        <td>
                          {cases.length === 0 ? (
                            <span style={{ color: 'var(--muted)', fontSize: 13 }}>—</span>
                          ) : (
                            <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                              {[...activeCases, ...cases.filter((c: any) => !isActiveCaseStatus(c.status))].map((c: any) => {
                                const sc = c.statusColor
                                  ? { bg: `${c.statusColor}22`, color: c.statusColor }
                                  : (STATUS_COLORS[c.status] || { bg: 'var(--bg)', color: 'var(--muted)' })
                                const isArchived = isClosedCaseStatus(c.status)
                                return (
                                  <div key={c.id} style={{ display: 'flex', alignItems: 'center', gap: 5, opacity: isArchived ? 0.5 : 1 }}>
                                    {c.service ? (
                                      <div style={{ display: 'flex', alignItems: 'center', gap: 4, flex: 1, minWidth: 0 }}>
                                        <div style={{ width: 7, height: 7, borderRadius: '50%', background: c.service.color || '#3b82f6', flexShrink: 0 }} />
                                        <span style={{ fontSize: 11, fontWeight: 500, color: 'var(--text)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: 150 }}>{c.service.name}</span>
                                      </div>
                                    ) : (
                                      <div style={{ display: 'flex', alignItems: 'center', gap: 4, flex: 1 }}>
                                        <div style={{ width: 7, height: 7, borderRadius: '50%', background: '#d1d5db', flexShrink: 0 }} />
                      <span style={{ fontSize: 11, color: 'var(--muted)', fontFamily: 'monospace' }}>{c.caseNumber || '—'}</span>
                                      </div>
                                    )}
                                    <span className="badge" style={{ background: sc.bg, color: sc.color, fontSize: 10, padding: '1px 6px', flexShrink: 0 }}>{caseStatusLabel(lang, c.status)}</span>
                                  </div>
                                )
                              })}
                            </div>
                          )}
                        </td>
                      )}
                      <td onClick={e => e.stopPropagation()} style={{ textAlign: 'center' }}>
                        <Link href={`/clients/${client.id}`} style={{ color: 'var(--muted)', fontSize: 18, textDecoration: 'none' }}>···</Link>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  )
}
