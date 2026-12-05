import type { SubmitEvent } from 'react'

import { useState } from 'react'

import type { TDictationState } from '../../useSetDictation'

import styles from './NoteDictation.module.scss'

type Props = {
  id: string
  state: TDictationState
  readOnly: boolean
  onApply: (text: string) => void
  onCancel: () => void
  onRetry: () => void
}

const focusControl = (control: HTMLElement | null) => control?.focus()

export const NoteDictation = ({ id, state, readOnly, onApply, onCancel, onRetry }: Props) => {
  const [draft, setDraft] = useState<string>()
  const canRetry = state.status === 'error' && state.canRetry
  const text = draft ?? (state.status === 'recognized' ? state.transcript : '')
  const canApply = !readOnly && state.status === 'recognized' && text.trim() !== ''

  const handleSubmit = (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (canApply) onApply(text)
  }

  return (
    <form id={id} className={styles.form} aria-label="Диктовка заметки" onSubmit={handleSubmit}>
      {state.status === 'listening' ? <output>Слушаю. Скажите, что добавить к заметке.</output> : null}
      {state.status === 'error' ? (
        <p className={styles.error} role="alert">
          {state.message}
        </p>
      ) : null}
      {state.status === 'recognized' ? (
        <div className={styles.field}>
          <label htmlFor={`${id}-text`}>Распознанный текст</label>
          <textarea
            ref={focusControl}
            id={`${id}-text`}
            rows={2}
            value={text}
            readOnly={readOnly}
            onChange={(event) => setDraft(event.currentTarget.value)}
          />
        </div>
      ) : null}
      <div className={styles.actions}>
        {state.status === 'recognized' ? (
          <button type="submit" disabled={!canApply}>
            Добавить к заметке
          </button>
        ) : null}
        {canRetry ? (
          <button type="button" ref={focusControl} disabled={readOnly} onClick={onRetry}>
            Повторить голосовой ввод
          </button>
        ) : null}
        <button
          type="button"
          ref={state.status === 'recognized' || canRetry ? undefined : focusControl}
          onClick={onCancel}
        >
          Отмена
        </button>
      </div>
    </form>
  )
}
