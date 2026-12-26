'use client'

import styles from './Connections.module.css'
import Link from 'next/link'
import { useCallback, useEffect, useRef, useState } from 'react'
import { useLanguage } from '@/context/LanguageContext'

type Mode = 'off' | 'reports' | 'current'
type Provider = {
  client: 'legalhub-organizations-chatgpt' | 'legalhub-organizations-claude'
  label: 'ChatGPT' | 'Claude'
  mode: Mode
  granted: Mode
  connected: boolean
  csrf: string
}
type Controls = { name: string; resource: string; items: Provider[] }

const copy = {
  ru: {
    back: 'Настройки', title: 'Подключения ChatGPT и Claude',
    notice: 'Подключайте только свой аккаунт. Выбранный сервис сможет получать ответы с данными этой компании. Проверьте права доступа к истории чатов.', open: 'Открыть',
    choose: 'Выберите доступ отдельно для каждого приложения. Оба режима позволяют только читать данные.',
    reports: 'Только отчёты', current: 'Отчёты и текущие данные', off: 'Отозвать доступ',
    reportsNote: 'Сводные показатели на дату выпуска отчёта. Малые группы скрыты.',
    currentNote: 'Дополнительно доступны актуальные суммы, малые выборки, статусы, ответственные и ссылки на дела. Без контактов, файлов и переписки.',
    consent: 'Выбор режима разрешает доступ на срок до года. Смена режима отключит прежнее подключение этого приложения. Отзыв не удаляет уже полученные ответы.',
    disabled: 'Доступ закрыт', pending: 'Доступ разрешён. Подтвердите OAuth в приложении.', active: 'Подключено',
    limit: 'Разрешённый уровень', granted: 'Полученный доступ',
    guide: 'Как подключить свой аккаунт',
    details: 'Добавьте отдельное подключение LegalHub в своём аккаунте. Введите адрес MCP и Client ID ниже. Выберите OAuth без API-ключа и секрета клиента. Если подключение уже создано, выберите «Переподключить». Войдите в CRM, проверьте компанию и подтвердите уровень доступа. Здесь обновите статус.',
    refresh: 'Обновить статус', error: 'Не удалось проверить доступ. Обновите статус.', loading: 'Проверяем доступ…',
  },
  uk: {
    back: 'Налаштування', title: 'Підключення ChatGPT і Claude',
    notice: 'Підключайте лише свій обліковий запис. Вибраний сервіс зможе отримувати відповіді з даними цієї компанії. Перевірте права доступу до історії чатів.', open: 'Відкрити',
    choose: 'Виберіть доступ окремо для кожного застосунку. Обидва режими дозволяють лише читати дані.',
    reports: 'Лише звіти', current: 'Звіти й поточні дані', off: 'Відкликати доступ',
    reportsNote: 'Зведені показники на дату випуску звіту. Малі групи приховано.',
    currentNote: 'Додатково доступні актуальні суми, малі вибірки, статуси, відповідальні та посилання на справи. Без контактів, файлів і листування.',
    consent: 'Вибір режиму дозволяє доступ на строк до року. Зміна режиму вимкне попереднє підключення цього застосунку. Відкликання доступу не видаляє отримані раніше відповіді.',
    disabled: 'Доступ закрито', pending: 'Доступ дозволено. Підтвердьте OAuth у застосунку.', active: 'Підключено',
    limit: 'Дозволений рівень', granted: 'Наданий доступ',
    guide: 'Як підключити свій обліковий запис',
    details: 'Додайте окреме підключення LegalHub у своєму обліковому записі. Введіть адресу MCP та Client ID нижче. Виберіть OAuth без API-ключа й секрету клієнта. Для наявного підключення виберіть «Підключити знову». Увійдіть у CRM, перевірте компанію та підтвердьте рівень доступу. Тут оновіть статус.',
    refresh: 'Оновити статус', error: 'Не вдалося перевірити доступ. Оновіть статус.', loading: 'Перевіряємо доступ…',
  },
  pl: {
    back: 'Ustawienia', title: 'Połączenia z ChatGPT i Claude',
    notice: 'Połącz tylko własne konto. Wybrana usługa będzie mogła otrzymywać odpowiedzi z danymi tej firmy. Sprawdź, kto ma dostęp do historii czatów.', open: 'Otwórz',
    choose: 'Wybierz dostęp osobno dla każdej aplikacji. Oba tryby pozwalają wyłącznie na odczyt.',
    reports: 'Tylko raporty', current: 'Raporty i bieżące dane', off: 'Cofnij dostęp',
    reportsNote: 'Zestawienia na dzień publikacji raportu. Małe grupy są ukryte.',
    currentNote: 'Dodatkowo dostępne są aktualne kwoty, małe grupy, statusy, osoby odpowiedzialne i linki do spraw. Bez kontaktów, plików i korespondencji.',
    consent: 'Wybór trybu udziela dostępu na okres do roku. Zmiana trybu rozłączy tę aplikację. Cofnięcie dostępu nie usuwa wcześniejszych odpowiedzi.',
    disabled: 'Brak dostępu', pending: 'Dostęp przyznany. Potwierdź OAuth w aplikacji.', active: 'Połączono',
    limit: 'Dozwolony zakres', granted: 'Przyznany dostęp',
    guide: 'Jak połączyć swoje konto',
    details: 'Dodaj osobne połączenie LegalHub na swoim koncie. Wpisz poniższy adres MCP i Client ID. Wybierz OAuth bez klucza API i sekretu klienta. Dla istniejącego połączenia wybierz „Połącz ponownie”. Zaloguj się do CRM, sprawdź firmę i potwierdź zakres dostępu. Odśwież tutaj status.',
    refresh: 'Odśwież status', error: 'Nie udało się sprawdzić dostępu. Odśwież status.', loading: 'Sprawdzanie dostępu…',
  },
}

export default function TenantConnections() {
  const { lang } = useLanguage()
  const t = copy[lang]
  const [controls, setControls] = useState<Controls>()
  const [error, setError] = useState(false)
  const [busy, setBusy] = useState(true)
  const pending = useRef<AbortController | null>(null)
  const refresh = useCallback(async (change?: { client: string; csrf: string; mode: Mode }) => {
    pending.current?.abort()
    const controller = new AbortController()
    pending.current = controller
    const options = { signal: controller.signal, redirect: 'error' as const, cache: 'no-store' as const }
    const timeout = setTimeout(() => controller.abort(), 15000)
    setBusy(true)
    setError(false)
    try {
      if (change) {
        const saved = await fetch('/api/tenant-control', { ...options, method: 'POST', body: new URLSearchParams(change) })
        if (saved.status !== 204) throw Error()
      }
      const result = await fetch('/api/tenant-control', options)
      if (!result.ok) throw Error()
      const data: Controls = await result.json()
      if (!controller.signal.aborted) setControls(data)
    } catch {
      if (pending.current === controller) {
        setControls(undefined)
        setError(true)
      }
    } finally {
      clearTimeout(timeout)
      if (pending.current === controller) {
        pending.current = null
        setBusy(false)
      }
    }
  }, [])

  useEffect(() => {
    void refresh()
    const update = () => { if (!pending.current) void refresh() }
    window.addEventListener('focus', update)
    return () => {
      pending.current?.abort()
      pending.current = null
      window.removeEventListener('focus', update)
    }
  }, [refresh])

  const button = { whiteSpace: 'normal' as const, minHeight: 44, height: 'auto', padding: '10px 14px' }
  return <main className="page-body" style={{ maxWidth: 820, overflowWrap: 'anywhere', lineHeight: 1.5 }}>
    <Link href="/settings">← {t.back}</Link>
    <h1 className="page-title" style={{ marginBlock: 12 }}>{t.title}</h1>
    <p>{t.notice}</p>
    <div role="status">{busy ? t.loading : error ? t.error : null}</div>
    {controls && <>
      <h2 style={{ marginTop: 16 }}>{controls.name}</h2>
      <p>{t.choose}</p>
      <dl style={{ display: 'grid', gap: 4, marginBlock: 12 }}>
        <dt><strong>{t.reports}</strong></dt><dd>{t.reportsNote}</dd>
        <dt><strong>{t.current}</strong></dt><dd>{t.currentNote}</dd>
      </dl>
      <p>{t.consent}</p>
      <div className={styles.services}>
      {controls.items.map(({ client, label, mode, granted, connected, csrf }) =>
        <article key={client} data-testid={client} data-mode={mode} data-granted={granted} data-connected={String(connected)}
          className="card" style={{ gap: 10 }} aria-label={label}>
          <h2>{label}</h2>
          <p aria-live="polite" style={{ marginBlock: 8 }}>
            {mode === 'off' ? t.disabled : <><strong>{connected ? t.active : t.pending}</strong><br />
              {t.limit} · {t[mode]}
              {connected && granted !== 'off' && <><br />{t.granted} · {t[granted]}</>}</>}
          </p>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            {(['reports', 'current', 'off'] as const).map(next =>
              <button type="button" key={next} data-testid={client + '-' + next}
                style={button} className={next === mode && mode !== 'off' ? 'btn btn-primary' : 'btn btn-secondary'}
                aria-pressed={next === 'off' ? undefined : next === mode}
                disabled={busy || next === mode}
                onClick={() => void refresh({ client, csrf, mode: next })}>{t[next]}</button>
            )}
          </div>
          {mode !== 'off' && <details style={{ width: '100%' }}>
            <summary style={{ cursor: 'pointer', paddingBlock: 8 }}>{t.guide}</summary>
            <p>{label} → Plugins → Add → {client === 'legalhub-organizations-chatgpt' ? 'Custom MCP server' : 'Custom connector'}</p>
            <p>{t.details}</p>
            <label>MCP URL<input style={{ width: '100%' }} readOnly value={controls.resource} onFocus={e => e.target.select()} /></label>
            <label>Client ID<input style={{ width: '100%' }} readOnly value={client} onFocus={e => e.target.select()} /></label>
            <a className="btn btn-primary" style={button} href={label === 'ChatGPT' ? 'https://chatgpt.com/' : 'https://claude.ai/plugins/yours'} target="_blank" rel="noopener noreferrer">{t.open} {label} ↗</a>
          </details>}
        </article>)}
      </div>
    </>}
    <button className="btn btn-secondary" style={button} disabled={busy} onClick={() => void refresh()}>{t.refresh}</button>
  </main>
}
