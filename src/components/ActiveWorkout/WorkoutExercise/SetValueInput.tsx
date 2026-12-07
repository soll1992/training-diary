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
  const { label, inputMode } = setFields[field]

  return (
    <div className={styles.field}>
      <label htmlFor={id}>{label}</label>
      <input
        id={id}
        type="text"
        inputMode={inputMode}
        value={draft ?? asText(value)}
        readOnly={readOnly}
        onChange={({ currentTarget: { value: text } }) => {
          const next = parseSetValue(text)
          if (next === undefined) return
          setDraft(text === asText(next) ? undefined : text)
          if (next !== value) onChange(next)
        }}
        onBlur={() => setDraft(undefined)}
      />
    </div>
  )
}
