import type { SubmitEvent } from 'react'

import { useState } from 'react'

import type { TSetField, TSetValues } from '@/storage/workoutSets'

import { parseSetValue } from '@/storage/workoutSets'

import type { TDictationState } from '../../useSetDictation'

import { setFields } from '../setFields'
import { parseSetPhrase } from './parseSetPhrase'
import styles from './SetDictation.module.scss'

type Props = {
  id: string
  setNumber: number
  state: TDictationState
  readOnly: boolean
  onApply: (values: TSetValues) => void
  onCancel: () => void
  onRetry: () => void
}

const phraseError = 'Не удалось разобрать фразу. Скажите вес и повторы через «на» или введите их вручную.'
const focusControl = (control: HTMLElement | null) => control?.focus()
const getDictationError = (state: TDictationState, hasPreview: boolean) => {
  if (state.status === 'error') return state.message
  if (state.status === 'recognized' && !hasPreview) return `Распознано «${state.transcript}». ${phraseError}`
  return null
}

export const SetDictation = ({ id, setNumber, state, readOnly, onApply, onCancel, onRetry }: Props) => {
  const [edits, setEdits] = useState<Partial<Record<TSetField, string>>>({})
  const [invalid, setInvalid] = useState<TSetField>()
  const preview = state.status === 'recognized' ? parseSetPhrase(state.transcript) : undefined
  const error = getDictationError(state, preview !== undefined)
  const canRetry = error !== null && (state.status !== 'error' || state.canRetry)

  const showError = (form: HTMLFormElement, field: TSetField) => {
    setInvalid(field)
    const input = form.elements.namedItem(field)
    if (input instanceof HTMLInputElement) input.focus()
  }

  const handleSubmit = (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (readOnly || !preview) return

    const weightKg = parseSetValue(edits.weightKg ?? preview.weightKg)
    const reps = parseSetValue(edits.reps ?? preview.reps)
    if (typeof weightKg === 'number' && typeof reps === 'number') {
      onApply({ weightKg, reps })
      return
    }
    showError(event.currentTarget, typeof weightKg === 'number' ? 'reps' : 'weightKg')
  }

  const errorId = `${id}-error`
  return (
    <form className={styles.form} id={id} aria-label={`Диктовка подхода ${setNumber}`} onSubmit={handleSubmit}>
      {state.status === 'listening' ? (
        <output className={styles.hint}>Слушаю. Скажите, например, «сорок на десять».</output>
      ) : null}
      {error ? (
        <p className={styles.error} role="alert">
          {error}
        </p>
      ) : null}
      {preview ? <p className={styles.hint}>Проверьте вес и повторы перед подтверждением.</p> : null}
      {preview
        ? (['weightKg', 'reps'] as const).map((field) => (
            <div className={styles.field} key={field}>
              <label htmlFor={`${id}-${field}`}>{setFields[field].label}</label>
              <input
                ref={field === 'weightKg' ? focusControl : undefined}
                id={`${id}-${field}`}
                name={field}
                type="text"
                inputMode={setFields[field].inputMode}
                value={edits[field] ?? preview[field]}
                readOnly={readOnly}
                aria-invalid={invalid === field && edits[field] === ''}
                aria-describedby={invalid === field ? errorId : undefined}
                onChange={({ currentTarget: { value } }) => {
                  if (parseSetValue(value) === undefined) {
                    setInvalid(field)
                    return
                  }
                  setEdits({ ...edits, [field]: value })
                  if (invalid === field) setInvalid(undefined)
                }}
              />
            </div>
          ))
        : null}
      {invalid ? (
        <p className={styles.error} id={errorId} role="alert">
          {setFields[invalid].error}
        </p>
      ) : null}
      <div className={styles.actions}>
        {preview ? (
          <button type="submit" disabled={readOnly}>
            Подтвердить
          </button>
        ) : null}
        {canRetry ? (
          <button type="button" ref={focusControl} disabled={readOnly} onClick={onRetry}>
            Повторить голосовой ввод
          </button>
        ) : null}
        <button type="button" ref={!preview && !canRetry ? focusControl : undefined} onClick={onCancel}>
          Отмена
        </button>
      </div>
    </form>
  )
}
