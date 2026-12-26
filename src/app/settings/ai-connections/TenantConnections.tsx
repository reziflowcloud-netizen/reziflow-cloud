'use client'

import Link from 'next/link'
import { useCallback, useEffect, useRef, useState } from 'react'
import { useLanguage } from '@/context/LanguageContext'

type Mode = 'off' | 'reports' | 'current'
type Provider = {
  client: 'synthetic-chatgpt' | 'synthetic-claude'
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
    test: 'Тестовый стенд с вымышленными данными. Внешние подключения запрещены. Используйте адрес только в локальном имитаторе.',
    choose: 'Выберите доступ отдельно для каждого приложения. Оба режима позволяют только читать данные.',
    reports: 'Только отчёты', current: 'Отчёты и текущие данные', off: 'Отозвать доступ',
    reportsNote: 'Сводные показатели на дату выпуска отчёта. Малые группы скрыты.',
    currentNote: 'Дополнительно доступны актуальные суммы, малые выборки, статусы, ответственные и ссылки на дела. Без контактов, файлов и переписки.',
    consent: 'Выбор режима разрешает доступ на срок до года. Смена режима отключит прежнее подключение этого приложения. Отзыв не удаляет уже полученные ответы.',
    disabled: 'Доступ закрыт', pending: 'Доступ разрешён. Подтвердите OAuth в приложении.', active: 'Подключено',
    limit: 'Разрешённый уровень', granted: 'Полученный доступ',
    guide: 'Как подключить свой аккаунт',
    details: 'Для проверки укажите MCP URL и Client ID в имитаторе. Выберите OAuth без API-ключа и секрета клиента. Войдите в CRM, проверьте компанию и уровень доступа, затем подтвердите. Вернитесь сюда и обновите статус.',
    refresh: 'Обновить статус', error: 'Не удалось проверить доступ. Обновите статус.', loading: 'Проверяем доступ…',
  },
  uk: {
    back: 'Налаштування', title: 'Підключення ChatGPT і Claude',
    test: 'Тестовий стенд із вигаданими даними. Зовнішні підключення заборонено. Використовуйте адресу лише в локальному імітаторі.',
    choose: 'Виберіть доступ окремо для кожного застосунку. Обидва режими дозволяють лише читати дані.',
    reports: 'Лише звіти', current: 'Звіти й поточні дані', off: 'Відкликати доступ',
    reportsNote: 'Зведені показники на дату випуску звіту. Малі групи приховано.',
    currentNote: 'Додатково доступні актуальні суми, малі вибірки, статуси, відповідальні та посилання на справи. Без контактів, файлів і листування.',
    consent: 'Вибір режиму дозволяє доступ на строк до року. Зміна режиму вимкне попереднє підключення цього застосунку. Відкликання доступу не видаляє отримані раніше відповіді.',
    disabled: 'Доступ закрито', pending: 'Доступ дозволено. Підтвердьте OAuth у застосунку.', active: 'Підключено',
    limit: 'Дозволений рівень', granted: 'Наданий доступ',
    guide: 'Як підключити свій обліковий запис',
    details: 'Для перевірки вкажіть MCP URL та Client ID в імітаторі. Виберіть OAuth без API-ключа та секрету клієнта. Увійдіть у CRM, перевірте компанію та рівень доступу й підтвердьте. Поверніться сюди та оновіть статус.',
    refresh: 'Оновити статус', error: 'Не вдалося перевірити доступ. Оновіть статус.', loading: 'Перевіряємо доступ…',
  },
  pl: {
    back: 'Ustawienia', title: 'Połączenia z ChatGPT i Claude',
    test: 'Środowisko testowe z fikcyjnymi danymi. Połączenia zewnętrzne są zabronione. Adresu używaj tylko w lokalnym symulatorze.',
    choose: 'Wybierz dostęp osobno dla każdej aplikacji. Oba tryby pozwalają wyłącznie na odczyt.',
    reports: 'Tylko raporty', current: 'Raporty i bieżące dane', off: 'Cofnij dostęp',
    reportsNote: 'Zestawienia na dzień publikacji raportu. Małe grupy są ukryte.',
    currentNote: 'Dodatkowo dostępne są aktualne kwoty, małe grupy, statusy, osoby odpowiedzialne i linki do spraw. Bez kontaktów, plików i korespondencji.',
    consent: 'Wybór trybu udziela dostępu na okres do roku. Zmiana trybu rozłączy tę aplikację. Cofnięcie dostępu nie usuwa wcześniejszych odpowiedzi.',
    disabled: 'Brak dostępu', pending: 'Dostęp przyznany. Potwierdź OAuth w aplikacji.', active: 'Połączono',
    limit: 'Dozwolony zakres', granted: 'Przyznany dostęp',
    guide: 'Jak połączyć swoje konto',
    details: 'Podaj MCP URL i Client ID w symulatorze. Wybierz OAuth bez klucza API i sekretu klienta. Zaloguj się do CRM, sprawdź firmę i zakres dostępu, a następnie potwierdź. Wróć tutaj i odśwież status.',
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
    setBusy(true)
    setError(false)
    try {
      if (change) {
        const saved = await fetch('/tenant-controls', { ...options, method: 'POST', body: new URLSearchParams(change) })
        if (saved.status !== 204) throw Error()
      }
      const result = await fetch('/tenant-controls', options)
      if (!result.ok) throw Error()
      const data: Controls = await result.json()
      if (!controller.signal.aborted) setControls(data)
    } catch {
      if (!controller.signal.aborted) {
        setControls(undefined)
        setError(true)
      }
    } finally {
      if (!controller.signal.aborted) setBusy(false)
    }
  }, [])

  useEffect(() => {
    void refresh()
    return () => pending.current?.abort()
  }, [refresh])

  const button = { whiteSpace: 'normal' as const, minHeight: 44, height: 'auto', padding: '10px 14px' }
  return <main className="page-body" style={{ maxWidth: 820, overflowWrap: 'anywhere', lineHeight: 1.5 }}>
    <Link href="/settings">← {t.back}</Link>
    <h1 className="page-title" style={{ marginBlock: 12 }}>{t.title}</h1>
    <p>{t.test}</p>
    <div role="status">{busy ? t.loading : error ? t.error : null}</div>
    {controls && <>
      <h2 style={{ marginTop: 16 }}>{controls.name}</h2>
      <p>{t.choose}</p>
      <dl style={{ display: 'grid', gap: 4, marginBlock: 12 }}>
        <dt><strong>{t.reports}</strong></dt><dd>{t.reportsNote}</dd>
        <dt><strong>{t.current}</strong></dt><dd>{t.currentNote}</dd>
      </dl>
      <p>{t.consent}</p>
      {controls.items.map(({ client, label, mode, granted, connected, csrf }) =>
        <section key={client} data-testid={client} data-mode={mode} data-granted={granted} data-connected={String(connected)}
          className="card" style={{ marginBlock: 16 }} aria-label={label}>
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
          {mode !== 'off' && <details style={{ marginTop: 12 }}>
            <summary style={{ cursor: 'pointer', paddingBlock: 8 }}>{t.guide}</summary>
            <p>{label} → Plugins → Add → {client === 'synthetic-chatgpt' ? 'Custom MCP server' : 'Custom connector'}</p>
            <p>{t.test}</p>
            <p>{t.details}</p>
            <label>MCP URL<input style={{ width: '100%' }} readOnly value={controls.resource} onFocus={e => e.target.select()} /></label>
            <label>Client ID<input style={{ width: '100%' }} readOnly value={client} onFocus={e => e.target.select()} /></label>
          </details>}
        </section>)}
    </>}
    <button className="btn btn-secondary" style={button} disabled={busy} onClick={() => void refresh()}>{t.refresh}</button>
  </main>
}
