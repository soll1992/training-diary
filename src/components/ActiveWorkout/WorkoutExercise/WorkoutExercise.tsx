import type { MouseEvent, SubmitEvent } from 'react'

import { useId, useRef, useState } from 'react'

import type { TWorkoutExercise } from '@/storage/diaryModel'
import type { TWorkoutDiaryAction } from '@/storage/workoutDiary'
import type { TSetField, TSetPlan, TSetValues } from '@/storage/workoutSets'

import { canCompleteSet, filledSetsToRemove, maxSetCount, minimumSetCount, parseSetValue } from '@/storage/workoutSets'

import type { TSetDictation } from '../useSetDictation'

import { ExercisePhoto } from './ExercisePhoto'
import { NoteDictation } from './NoteDictation'
import { SetDictation } from './SetDictation'
import { setFields } from './setFields'
import { SetValueInput } from './SetValueInput'
import styles from './WorkoutExercise.module.scss'

type Props = {
  exercise: TWorkoutExercise
  name: string
  workoutId: string
  busy: boolean
  readOnly: boolean
  dictation: TSetDictation
  submit: (action: TWorkoutDiaryAction) => void
  onRemove: (event: MouseEvent<HTMLButtonElement>) => void
}

const fields = ['weightKg', 'reps'] as const
const bulkFields = ['count', ...fields] as const
type TBulkField = (typeof bulkFields)[number]
type TBulkDraft = { count?: string } & Record<TSetField, string>
type TBulkError = { field: TBulkField; message: string }

const parsePlan = (draft: TBulkDraft, currentCount: number, minimum: number) => {
  const count = parseSetValue('reps', draft.count ?? String(currentCount))
  if (count === null || count === undefined || count < minimum || count > maxSetCount) {
    return { error: { field: 'count', message: `Введите количество от ${minimum} до ${maxSetCount}.` } } as const
  }
  const weightKg = parseSetValue('weightKg', draft.weightKg)
  if (weightKg === undefined) return { error: { field: 'weightKg', message: setFields.weightKg.error } } as const
  const reps = parseSetValue('reps', draft.reps)
  if (reps === undefined) return { error: { field: 'reps', message: setFields.reps.error } } as const
  return { plan: { count, weightKg, reps } }
}

export const WorkoutExercise = ({ exercise, name, workoutId, busy, readOnly, dictation, submit, onRemove }: Props) => {
  const id = useId()
  const dialog = useRef<HTMLDialogElement>(null)
  const [draft, setDraft] = useState<TBulkDraft>({ weightKg: '', reps: '' })
  const [error, setError] = useState<TBulkError>()
  const [confirmation, setConfirmation] = useState<TSetPlan>()
  const [dictationRevisions, setDictationRevisions] = useState<Record<string, number>>({})
  const { catalogId, note, sets } = exercise
  const target = { workoutId, catalogId }
  const dictationFormId = `${id}-dictation`
  const noteDictationId = `${id}-note-dictation`
  const activeDictation = dictation.state?.target.catalogId === catalogId ? dictation.state : undefined
  const noteDictation = activeDictation?.target.setId === undefined ? activeDictation : undefined

  const applyDictation = (setId: string, values: TSetValues) => {
    submit({ type: 'edit-set-values', ...target, setId, values })
    setDictationRevisions((current) => ({ ...current, [setId]: (current[setId] ?? 0) + 1 }))
    dictation.close()
  }

  const apply = (plan: TSetPlan) => {
    submit({ type: 'apply-set-plan', ...target, plan })
    setDraft({ count: String(plan.count), weightKg: '', reps: '' })
  }

  const handlePlan = (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (busy) return

    const result = parsePlan(draft, sets.length, minimumSetCount(sets))
    if (result.error) {
      setError(result.error)
      const input = event.currentTarget.elements.namedItem(result.error.field)
      if (input instanceof HTMLInputElement) input.focus()
      return
    }

    const confirmedSetIds = filledSetsToRemove(sets, result.plan.count).map(({ id: setId }) => setId)
    const plan = { ...result.plan, confirmedSetIds }
    if (confirmedSetIds.length > 0) {
      setConfirmation(plan)
      dialog.current?.showModal()
      return
    }
    apply(plan)
  }

  return (
    <li className={styles.card} aria-labelledby={`${id}-name`}>
      <div className={styles.header}>
        <h3 className={styles.name} id={`${id}-name`} tabIndex={-1}>
          {name}
        </h3>
        <button type="button" aria-label={`Удалить «${name}»`} disabled={busy} onClick={onRemove}>
          Удалить
        </button>
      </div>
      <ExercisePhoto catalogId={catalogId} name={name} />
      <form className={styles.plan} aria-labelledby={`${id}-plan`} onSubmit={handlePlan}>
        <h4 id={`${id}-plan`} className={styles.heading}>
          Общие параметры
        </h4>
        <p className={styles.hint}>Пустые поля веса и повторов сохраняют значения в строках.</p>
        <div className={styles.planFields}>
          {bulkFields.map((field) => {
            const config =
              field === 'count' ? ({ label: 'Количество', inputMode: 'numeric' } as const) : setFields[field]
            const invalid = error?.field === field
            return (
              <div className={styles.field} key={field}>
                <label htmlFor={`${id}-${field}`}>{config.label}</label>
                <input
                  type="text"
                  id={`${id}-${field}`}
                  name={field}
                  inputMode={config.inputMode}
                  value={draft[field] ?? String(sets.length)}
                  readOnly={busy}
                  aria-invalid={invalid}
                  aria-describedby={invalid ? `${id}-plan-error` : undefined}
                  onChange={(event) => {
                    setDraft({ ...draft, [field]: event.currentTarget.value })
                    if (invalid) setError(undefined)
                  }}
                />
              </div>
            )
          })}
        </div>
        {error ? (
          <p className={styles.error} id={`${id}-plan-error`} role="alert">
            {error.message}
          </p>
        ) : null}
        <button type="submit" className={styles.planSubmit} aria-disabled={busy}>
          Применить
        </button>
      </form>
      <p className={styles.hint}>Для отметки укажите вес и повторы.</p>
      <ol className={styles.sets} aria-label="Подходы">
        {sets.map((set, index) => (
          <li key={set.id}>
            <form onSubmit={(event) => event.preventDefault()}>
              <fieldset className={styles.set}>
                <legend>
                  Подход {index + 1}
                  {set.completed ? ' · выполнен' : ''}
                </legend>
                {fields.map((field) => (
                  <SetValueInput
                    key={`${field}-${dictationRevisions[set.id] ?? 0}`}
                    field={field}
                    value={set[field]}
                    readOnly={readOnly || set.completed}
                    onChange={(value) => submit({ type: 'edit-set', ...target, setId: set.id, field, value })}
                  />
                ))}
                <button
                  type="button"
                  className={styles.setCompletion}
                  aria-disabled={busy || (!set.completed && !canCompleteSet(set))}
                  onClick={(event) => {
                    if (busy) return
                    if (!set.completed && (!canCompleteSet(set) || !event.currentTarget.form?.reportValidity())) return
                    if (activeDictation?.target.setId === set.id) dictation.close()
                    submit({ type: 'complete-set', ...target, setId: set.id, completed: !set.completed })
                  }}
                >
                  {set.completed ? 'Снять отметку' : 'Отметить выполненным'}
                </button>
                {set.completed ? null : (
                  <button
                    type="button"
                    className={styles.setCompletion}
                    disabled={readOnly}
                    aria-expanded={activeDictation?.target.setId === set.id}
                    aria-controls={activeDictation?.target.setId === set.id ? dictationFormId : undefined}
                    onClick={(event) => {
                      if (activeDictation?.target.setId === set.id) dictation.close()
                      else dictation.start({ catalogId, setId: set.id }, event.currentTarget)
                    }}
                  >
                    Микрофон
                  </button>
                )}
              </fieldset>
            </form>
            {!set.completed && activeDictation?.target.setId === set.id ? (
              <SetDictation
                key={activeDictation.number}
                id={dictationFormId}
                setNumber={index + 1}
                state={activeDictation}
                readOnly={readOnly}
                onApply={(values) => applyDictation(set.id, values)}
                onCancel={dictation.close}
                onRetry={dictation.retry}
              />
            ) : null}
          </li>
        ))}
      </ol>
      <div className={styles.field}>
        <label htmlFor={`${id}-note`}>Заметка</label>
        <textarea
          id={`${id}-note`}
          rows={2}
          value={note}
          readOnly={readOnly}
          onChange={(event) => submit({ type: 'edit-note', ...target, note: event.currentTarget.value })}
        />
        <button
          type="button"
          className={styles.noteDictation}
          disabled={readOnly}
          aria-expanded={noteDictation !== undefined}
          aria-controls={noteDictation ? noteDictationId : undefined}
          onClick={(event) => {
            if (noteDictation) dictation.close()
            else dictation.start({ catalogId }, event.currentTarget)
          }}
        >
          Надиктовать заметку
        </button>
      </div>
      {noteDictation ? (
        <NoteDictation
          key={noteDictation.number}
          id={noteDictationId}
          state={noteDictation}
          readOnly={readOnly}
          onApply={(text) => {
            submit({ type: 'append-note', ...target, text })
            dictation.close()
          }}
          onCancel={dictation.close}
          onRetry={dictation.retry}
        />
      ) : null}
      <dialog
        className={styles.dialog}
        ref={dialog}
        aria-labelledby={`${id}-remove-title`}
        aria-describedby={`${id}-remove-description`}
        onClose={() => setConfirmation(undefined)}
      >
        <h1 id={`${id}-remove-title`}>Удалить заполненные подходы?</h1>
        <p id={`${id}-remove-description`}>Будут удалены заполненные строки: {confirmation?.confirmedSetIds.length}.</p>
        <form method="dialog" className={styles.dialogActions}>
          <button type="submit">Отмена</button>
          <button
            type="button"
            className={styles.confirm}
            onClick={() => {
              if (!confirmation) return
              apply(confirmation)
              dialog.current?.close()
            }}
          >
            Подтвердить удаление
          </button>
        </form>
      </dialog>
    </li>
  )
}
