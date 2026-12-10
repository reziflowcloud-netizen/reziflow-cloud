'use client'

import { useEffect, useRef, useState } from 'react'
import { getWordFormFields, wordFormDefaults, wordFormLabel } from '@/lib/wordForms'

export default function WordFormDialog({ type, name, client, lang, close, download }: {
  type: string
  name: string
  client: Record<string, unknown> | undefined
  lang: string
  close: () => void
  download: (values: Record<string, string>) => Promise<boolean>
}) {
  const [values, setValues] = useState(() => wordFormDefaults(type, client))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(false)
  const dialog = useRef<HTMLDialogElement>(null)
  const fields = getWordFormFields(type) ?? []
  useEffect(() => {
    const node = dialog.current
    node?.showModal()
    return () => node?.close()
  }, [])
  const cancel = wordFormLabel(['Anuluj', 'Отмена', 'Скасувати'], lang)
  const submit = wordFormLabel(['Pobierz DOCX', 'Скачать DOCX', 'Завантажити DOCX'], lang)
  const hint = wordFormLabel(['Sprawdź dane z CRM. Uzupełnij brakujące informacje i zaznacz odpowiedzi.',
    'Проверьте данные из CRM. Заполните недостающие сведения и выберите ответы.',
    'Перевірте дані з CRM. Заповніть відсутні відомості та виберіть відповіді.'], lang)

  return <dialog ref={dialog} aria-labelledby="word-form-heading" onCancel={event => {
    event.preventDefault()
    if (!busy) close()
  }} style={{
    color: 'var(--text)', background: 'var(--surface, var(--bg))', border: '1px solid var(--border)', borderRadius: 12,
    width: 'min(calc(100% - 24px), 580px)', maxBlockSize: 'min(88vh, 88dvh)', margin: 'auto', padding: 16,
  }}>
    <h2 id="word-form-heading" style={{ fontSize: 19, margin: '0 0 8px' }}>{name}</h2>
    <p style={{ color: 'var(--muted)', marginBottom: 16 }}>{hint}</p>
    <form onSubmit={async event => {
      event.preventDefault()
      if (busy) return
      setBusy(true)
      setError(false)
      try {
        const input = values.dependents === 'no'
          ? Object.fromEntries(Object.entries(values).filter(([key]) => !/^family[1-5]$/.test(key))) : values
        if (await download(input)) close()
        else setError(true)
      } catch { setError(true) } finally { setBusy(false) }
    }}>
      <fieldset disabled={busy} style={{ border: 0, padding: 0, margin: 0, display: 'grid', gap: 12 }}>
        {fields.map(field => {
          if (/^family[1-5]$/.test(field.key) && values.dependents !== 'yes') return null
          const label = wordFormLabel(field.label, lang)
          const onChange = (event: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
            const value = event.target.value
            setValues(current => ({ ...current, [field.key]: value }))
          }
          return <label key={field.key} style={{ display: 'grid', gap: 5 }}>
            <span className="label">{label}</span>
            {field.kind === 'choice' || field.kind === 'grammar'
              ? <select className="select" required value={values[field.key] || ''} onChange={onChange} style={{ minHeight: 44 }}>
                  <option value="">{wordFormLabel(['Wybierz', 'Выберите', 'Виберіть'], lang)}</option>
                  {field.kind === 'choice' ? <>
                    <option value="yes">{wordFormLabel(['TAK', 'Да', 'Так'], lang)}</option>
                    <option value="no">{wordFormLabel(['NIE', 'Нет', 'Ні'], lang)}</option>
                  </> : <>
                    <option value="m">Pan / пан</option>
                    <option value="f">Pani / пані</option>
                  </>}
                </select>
              : <input className="input" type={field.kind === 'date' ? 'date' : 'text'} value={values[field.key] || ''}
                  required={!field.optional} maxLength={field.max ?? (field.kind === 'year' ? 4 : undefined)}
                  min={field.kind === 'date' ? '1900-01-01' : undefined}
                  inputMode={field.kind === 'year' ? 'numeric' : undefined}
                  pattern={field.kind === 'year' ? '(19|20)[0-9]{2}' : undefined}
                  onChange={onChange} style={{ minHeight: 44, minWidth: 0 }} />}
          </label>
        })}
      </fieldset>
      {error && <p role="alert" style={{ marginTop: 12 }}>{wordFormLabel([
        'Nie udało się wygenerować dokumentu. Sprawdź pola i szablon.',
        'Не удалось создать документ. Проверьте поля и шаблон.',
        'Не вдалося створити документ. Перевірте поля та шаблон.',
      ], lang)}</p>}
      <div style={{ display: 'flex', justifyContent: 'end', flexWrap: 'wrap', gap: 8, marginTop: 16 }}>
        <button type="button" className="btn btn-secondary" style={{ minHeight: 44 }} disabled={busy} onClick={close}>{cancel}</button>
        <button type="submit" className="btn btn-primary" style={{ minHeight: 44 }} disabled={busy}>{submit}</button>
      </div>
    </form>
  </dialog>
}
