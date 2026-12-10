'use client'

import type { FormEvent } from 'react'
import type { Lang } from '@/lib/translations'
import { CASE_COMMENT_MAX_LENGTH } from '@/lib/caseCommentView'
import styles from './CaseCommentCard.module.css'

export type CommentRow = {
  id: string; text: string; author: string; createdAt: string; version: number
  editedAt: string | null; editedBy: string | null; canEdit: boolean
}

export type CommentEditor = {
  id: string; version: number; text: string; originalText: string
  error?: 'conflict' | 'forbidden' | 'failed'
  latest?: CommentRow
}

export type CommentEditActions = {
  editor: CommentEditor | null
  saving: boolean
  start: (item: CommentRow) => void
  change: (text: string) => void
  cancel: () => void
  save: () => void
  reviewLatest: () => void
}

const COPY = {
  ru: { edit: 'Редактировать комментарий', save: 'Сохранить комментарий', cancel: 'Отмена', edited: 'Изменено',
    conflict: 'Комментарий уже изменён. Ваш черновик сохранён. Сравните его с актуальным текстом перед повторным сохранением.',
    current: 'Актуальный текст', review: 'Текст проверен — продолжить', forbidden: 'Редактирование больше недоступно.',
    failed: 'Не удалось сохранить комментарий. Попробуйте ещё раз.' },
  uk: { edit: 'Редагувати коментар', save: 'Зберегти коментар', cancel: 'Скасувати', edited: 'Змінено',
    conflict: 'Коментар уже змінено. Чернетку збережено. Порівняйте її з актуальним текстом перед повторним збереженням.',
    current: 'Актуальний текст', review: 'Текст перевірено — продовжити', forbidden: 'Редагування більше недоступне.',
    failed: 'Не вдалося зберегти коментар. Спробуйте ще раз.' },
  pl: { edit: 'Edytuj komentarz', save: 'Zapisz komentarz', cancel: 'Anuluj', edited: 'Edytowano',
    conflict: 'Komentarz został już zmieniony. Twój szkic jest zachowany. Porównaj go z aktualną treścią przed ponownym zapisem.',
    current: 'Aktualna treść', review: 'Treść sprawdzona — kontynuuj', forbidden: 'Edycja nie jest już dostępna.',
    failed: 'Nie udało się zapisać komentarza. Spróbuj ponownie.' },
}

export default function CaseCommentCard({ item, actions, lang, locale, active }: {
  item: CommentRow; actions: CommentEditActions; lang: Lang; locale: string; active: boolean
}) {
  const copy = COPY[lang]
  const edit = actions.editor?.id === item.id ? actions.editor : null
  const submit = (event: FormEvent) => { event.preventDefault(); actions.save() }
  return <article className={`card ${styles.card}`}>
    <header className={styles.header}>
      <div className={styles.metadata}>
        <strong>{item.author}</strong>
        <time dateTime={item.createdAt}>{new Date(item.createdAt).toLocaleString(locale)}</time>
        {item.editedAt && <span className={styles.edited}>
          {copy.edited} · <time dateTime={item.editedAt}>{new Date(item.editedAt).toLocaleString(locale)}</time>
          {item.editedBy && <> · {item.editedBy}</>}
        </span>}
      </div>
      {item.canEdit && !edit && <button type="button" className={`btn btn-ghost ${styles.pencil}`}
        aria-label={copy.edit} title={copy.edit} disabled={Boolean(actions.editor)} onClick={() => actions.start(item)}>
        <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor"
          strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <path d="m15 6 3 3M5 19l4-.8 10-10a2.1 2.1 0 0 0-3-3L6 15.2 5 19Z" />
        </svg>
      </button>}
    </header>
    {!edit ? <div className={styles.text}>{item.text}</div> : <form onSubmit={submit} className={styles.form}>
      <textarea className="input" rows={4} maxLength={CASE_COMMENT_MAX_LENGTH} autoFocus={active} aria-label={copy.edit}
        value={edit.text} disabled={actions.saving} onChange={event => actions.change(event.target.value)} />
      {edit.error && <div className={styles.error} role="alert">{copy[edit.error]}</div>}
      {edit.latest && <div className={styles.latest}>
        <strong>{copy.current}</strong>
        <div className={styles.text}>{edit.latest.text}</div>
        {edit.latest.canEdit && <button type="button" className="btn btn-ghost" onClick={actions.reviewLatest}>{copy.review}</button>}
      </div>}
      <div className={styles.buttons}>
        <button type="button" className="btn btn-secondary" disabled={actions.saving} onClick={actions.cancel}>{copy.cancel}</button>
        <button type="submit" className="btn btn-primary" disabled={actions.saving || edit.error === 'forbidden'
          || edit.error === 'conflict' || !edit.text.trim() || edit.text.trim() === edit.originalText}>{copy.save}</button>
      </div>
    </form>}
  </article>
}
