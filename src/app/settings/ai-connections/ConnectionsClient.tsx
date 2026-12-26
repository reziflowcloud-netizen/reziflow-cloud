'use client'

import Link from 'next/link'
import { useCallback, useEffect, useRef, useState } from 'react'
import { useLanguage } from '@/context/LanguageContext'
import styles from './Connections.module.css'
import { copy } from './copy'

const services = [
  { id: 'chatgpt', name: 'ChatGPT', url: 'https://chatgpt.com/plugins/plugin_asdk_app_6b2e219952b48191b2fca222b2a0ec78' },
  { id: 'claude', name: 'Claude', url: 'https://claude.ai/plugins/yours' },
] as const
type Grant = 'current' | 'reports' | 'disconnected'
type Status = Record<typeof services[number]['id'], Grant> | 'waiting' | 'unknown' | 'denied'

export default function ConnectionsClient() {
  const { lang } = useLanguage()
  const t = copy[lang]
  const [status, setStatus] = useState<Status>('waiting')
  const active = useRef<AbortController | null>(null)
  const refresh = useCallback(async () => {
    active.current?.abort()
    const request = new AbortController()
    active.current = request
    setStatus('waiting')
    const timer = setTimeout(() => request.abort(), 15000)
    try {
      const response = await fetch('/bridge?status=1', {
        cache: 'no-store', credentials: 'same-origin', redirect: 'error', signal: request.signal,
      })
      const state = response.ok ? await response.json() : null
      if (request !== active.current) return
      if ([401, 403, 404].includes(response.status)) setStatus('denied')
      else if (services.every(({ id }) => ['current', 'reports', 'disconnected'].includes(state?.[id]))) setStatus(state)
      else setStatus('unknown')
    } catch {
      if (request === active.current) setStatus('unknown')
    } finally {
      clearTimeout(timer)
    }
  }, [])

  useEffect(() => {
    void refresh()
    // Re-check after returning from OAuth or the separate revocation form.
    window.addEventListener('focus', refresh)
    return () => {
      active.current?.abort()
      active.current = null
      window.removeEventListener('focus', refresh)
    }
  }, [refresh])

  const revokeUrl = '/bridge?manage=1' + (lang === 'ru' ? '' : '&lang=' + (lang === 'uk' ? 'ua' : 'pl'))
  return (
    <div className="page-body">
      <section className={styles.panel} aria-labelledby="connections-title">
        <div className={styles.bar}>
          <h1 id="connections-title">{t.title}</h1>
          <Link className="btn btn-secondary" href="/settings">{t.back}</Link>
        </div>
        {status === 'denied' ? <p role="alert">{t.denied}</p> : <>
          <p>{t.intro}</p>
          <div className={styles.services}>
            {services.map(({ id, name, url }) => {
              const mode = typeof status === 'string' ? status : status[id]
              return (
                <article className="card" key={id} aria-label={name}>
                  <h2>{name}</h2>
                  <span className={styles.status} data-state={mode} role="status">{t[mode]}</span>
                  <ol><li>{t[id]}</li><li>{t.consent}</li><li>{t.check}</li></ol>
                  <a className="btn btn-primary" href={url} target="_blank" rel="noopener noreferrer">{t.open} {name} ↗</a>
                </article>
              )
            })}
          </div>
          <div className={styles.bar}>
            <span className={styles.note}>{t.note}</span>
            <button type="button" className="btn btn-secondary" disabled={status === 'waiting'} onClick={refresh}>{t.refresh}</button>
          </div>
          <hr style={{ marginBlock: 20, border: 0, borderTop: '1px solid var(--border)' }} />
          <div className={styles.manage}>
            <p>{t.warning}</p>
            <a className="btn btn-secondary" href={revokeUrl} target="_blank" rel="noopener noreferrer">{t.revoke} ↗</a>
          </div>
        </>}
      </section>
    </div>
  )
}
