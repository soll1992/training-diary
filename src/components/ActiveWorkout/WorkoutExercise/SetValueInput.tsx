import { useId, useState } from 'react'

import type { TSetField } from '@/storage/workoutSets'

import { parseSetValue } from '@/storage/workoutSets'

import { setFields } from './setFields'
import styles from './WorkoutExercise.module.scss'

type Props = {
  field: TSetField
  value: number | null
  readOnly: boolean
  onChange: (value: number | null) => void
}

const decimalFormat = new Intl.NumberFormat('ru-RU', { useGrouping: false, maximumSignificantDigits: 21 })
const asText = (value: number | null) => (value === null ? '' : decimalFormat.format(value))

export const SetValueInput = ({ field, value, readOnly, onChange }: Props) => {
  const id = useId()
  const [draft, setDraft] = useState<string>()
  const [invalid, setInvalid] = useState(false)
  const { label, inputMode, error } = setFields[field]

  return (
    <div className={styles.field}>
      <label htmlFor={id}>{label}</label>
      <input
        id={id}
        type="text"
        inputMode={inputMode}
        value={draft ?? asText(value)}
        readOnly={readOnly}
        aria-invalid={invalid || undefined}
        aria-describedby={invalid ? `${id}-error` : undefined}
        onChange={(event) => {
          const text = event.currentTarget.value
          const next = parseSetValue(field, text)
          event.currentTarget.setCustomValidity(next === undefined ? error : '')
          setInvalid(false)
          setDraft(next !== undefined && text === asText(next) ? undefined : text)
          if (next !== undefined && next !== value) onChange(next)
        }}
        onBlur={() => {
          if (draft === undefined) return
          setInvalid(parseSetValue(field, draft) === undefined)
          setDraft(undefined)
        }}
      />
      {invalid ? (
        <span className={styles.error} id={`${id}-error`} role="alert">
          {error}
        </span>
      ) : null}
    </div>
  )
}
