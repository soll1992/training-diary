import type { SubmitEvent } from 'react'

import { useState } from 'react'

import type { TSetField, TSetValues } from '@/storage/workoutSets'

import { parseSetValue } from '@/storage/workoutSets'

import { setFields } from '../setFields'
import { parseSetPhrase } from './parseSetPhrase'
import styles from './SetDictation.module.scss'

type Props = {
  id: string
  setNumber: number
  readOnly: boolean
  onApply: (values: TSetValues) => void
  onCancel: () => void
}

type TInvalidField = TSetField | 'phrase'

const phraseError = 'Не удалось разобрать фразу. Укажите вес и повторы через «на» или введите их в строке подхода.'
const focusInput = (input: HTMLInputElement | null) => input?.focus()

export const SetDictation = ({ id, setNumber, readOnly, onApply, onCancel }: Props) => {
  const [phrase, setPhrase] = useState('')
  const [preview, setPreview] = useState<Record<TSetField, string>>()
  const [invalid, setInvalid] = useState<TInvalidField>()

  const showError = (form: HTMLFormElement, field: TInvalidField) => {
    setInvalid(field)
    const input = form.elements.namedItem(field)
    if (input instanceof HTMLInputElement) input.focus()
  }

  const handleSubmit = (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (readOnly) return

    if (!preview) {
      const parsed = parseSetPhrase(phrase)
      if (parsed) {
        setPreview(parsed)
        setInvalid(undefined)
      } else {
        showError(event.currentTarget, 'phrase')
      }
      return
    }

    const weightKg = parseSetValue('weightKg', preview.weightKg)
    const reps = parseSetValue('reps', preview.reps)
    if (typeof weightKg === 'number' && typeof reps === 'number') {
      onApply({ weightKg, reps })
      return
    }
    showError(event.currentTarget, typeof weightKg === 'number' ? 'reps' : 'weightKg')
  }

  const errorId = `${id}-error`
  return (
    <form className={styles.form} id={id} aria-label={`Диктовка подхода ${setNumber}`} onSubmit={handleSubmit}>
      {preview ? (
        <p className={styles.hint} id={`${id}-hint`}>
          Проверьте вес и повторы перед подтверждением.
        </p>
      ) : (
        <div className={styles.field}>
          <label htmlFor={`${id}-phrase`}>Фраза для диктовки</label>
          <p className={styles.hint} id={`${id}-hint`}>
            Например, «сорок на десять».
          </p>
          <input
            ref={focusInput}
            id={`${id}-phrase`}
            name="phrase"
            type="text"
            value={phrase}
            readOnly={readOnly}
            aria-invalid={invalid === 'phrase'}
            aria-describedby={invalid === 'phrase' ? `${id}-hint ${errorId}` : `${id}-hint`}
            onChange={(event) => {
              setPhrase(event.currentTarget.value)
              setInvalid(undefined)
            }}
          />
        </div>
      )}
      {preview
        ? (['weightKg', 'reps'] as const).map((field) => (
            <div className={styles.field} key={field}>
              <label htmlFor={`${id}-${field}`}>{setFields[field].label}</label>
              <input
                ref={field === 'weightKg' ? focusInput : undefined}
                id={`${id}-${field}`}
                name={field}
                type="text"
                inputMode={setFields[field].inputMode}
                value={preview[field]}
                readOnly={readOnly}
                aria-invalid={invalid === field}
                aria-describedby={invalid === field ? errorId : undefined}
                onChange={(event) => {
                  setPreview({ ...preview, [field]: event.currentTarget.value })
                  if (invalid === field) setInvalid(undefined)
                }}
              />
            </div>
          ))
        : null}
      {invalid ? (
        <p className={styles.error} id={errorId} role="alert">
          {invalid === 'phrase' ? phraseError : setFields[invalid].error}
        </p>
      ) : null}
      <div className={styles.actions}>
        <button type="submit" disabled={readOnly}>
          {preview ? 'Подтвердить' : 'Разобрать фразу'}
        </button>
        <button type="button" onClick={onCancel}>
          Отмена
        </button>
      </div>
    </form>
  )
}
