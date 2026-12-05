import type { MouseEvent } from 'react'

import { useId, useLayoutEffect, useRef, useState } from 'react'

import type { TWorkoutExercise } from '@/storage/diaryModel'
import type { TWorkoutDiaryAction } from '@/storage/workoutDiary'
import type { TSetValues } from '@/storage/workoutSets'

import { canCompleteSet, maxSetCount, needsSetRemovalConfirmation } from '@/storage/workoutSets'

import type { TSetDictation } from '../useSetDictation'

import { ExercisePhoto } from './ExercisePhoto'
import { NoteDictation } from './NoteDictation'
import { SetDictation } from './SetDictation'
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
const iconProps = {
  width: 20,
  height: 20,
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 2,
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
  'aria-hidden': true,
} as const

const microphoneIcon = (
  <svg {...iconProps}>
    <rect x="9" y="3" width="6" height="12" rx="3" />
    <path d="M5 11v1a7 7 0 0 0 14 0v-1M12 19v3" />
  </svg>
)

type TSetRemoval = { setId: string; index: number }

const keepSetActionVisible = (button: HTMLElement) => {
  const { top, bottom } = button.getBoundingClientRect()
  if (top < 0 || bottom > window.innerHeight) button.scrollIntoView({ block: 'nearest', behavior: 'instant' })
}

export const WorkoutExercise = ({ exercise, name, workoutId, busy, readOnly, dictation, submit, onRemove }: Props) => {
  const id = useId()
  const dialog = useRef<HTMLDialogElement>(null)
  const setList = useRef<HTMLOListElement>(null)
  const addSetButton = useRef<HTMLButtonElement>(null)
  const removalFocus = useRef<TSetRemoval>(null)
  const [confirmation, setConfirmation] = useState<TSetRemoval>()
  const [dictationRevisions, setDictationRevisions] = useState<Record<string, number>>({})
  const { catalogId, note, sets } = exercise
  const limitReached = sets.length >= maxSetCount
  const target = { workoutId, catalogId }
  const dictationFormId = `${id}-dictation`
  const noteDictationId = `${id}-note-dictation`
  const activeDictation = dictation.state?.target.catalogId === catalogId ? dictation.state : undefined
  const noteDictation = activeDictation?.target.setId === undefined ? activeDictation : undefined

  useLayoutEffect(() => {
    const addButton = addSetButton.current
    if (addButton && document.activeElement === addButton) keepSetActionVisible(addButton)

    const pending = removalFocus.current
    if (!pending || sets.some(({ id: setId }) => setId === pending.setId)) return

    removalFocus.current = null
    if (document.activeElement !== document.body) return

    const buttons = setList.current?.querySelectorAll<HTMLButtonElement>('[data-remove-set]')
    const button = buttons?.[Math.min(pending.index, sets.length - 1)] ?? addButton
    if (!button) return

    button.focus({ preventScroll: true })
    keepSetActionVisible(button)
  }, [sets])

  const applyDictation = (setId: string, values: TSetValues) => {
    submit({ type: 'edit-set-values', ...target, setId, values })
    setDictationRevisions((current) => ({ ...current, [setId]: (current[setId] ?? 0) + 1 }))
    dictation.close()
  }

  const removeSet = (removal: TSetRemoval, confirmed: boolean) => {
    removalFocus.current = removal
    submit({ type: 'remove-set', ...target, setId: removal.setId, confirmed })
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
      {sets.length > 0 ? <p className={styles.hint}>Для отметки укажите вес и повторы.</p> : null}
      <ol className={styles.sets} ref={setList} aria-label="Подходы">
        {sets.map((set, index) => (
          <li key={set.id}>
            <form onSubmit={(event) => event.preventDefault()}>
              <fieldset className={styles.set}>
                <legend>
                  Подход {index + 1}
                  {set.completed ? ' · выполнен' : ''}
                </legend>
                <div className={styles.setValues}>
                  {fields.map((field) => (
                    <SetValueInput
                      key={`${field}-${dictationRevisions[set.id] ?? 0}`}
                      field={field}
                      value={set[field]}
                      readOnly={readOnly || set.completed}
                      onChange={(value) => submit({ type: 'edit-set', ...target, setId: set.id, field, value })}
                    />
                  ))}
                </div>
                <div className={styles.setActions}>
                  <button
                    type="button"
                    className={styles.iconButton}
                    aria-label={`Выполнение подхода ${index + 1}`}
                    aria-pressed={set.completed}
                    aria-disabled={busy || (!set.completed && !canCompleteSet(set))}
                    title={set.completed ? 'Снять отметку' : 'Отметить выполненным'}
                    onClick={(event) => {
                      if (busy) return
                      if (!set.completed && (!canCompleteSet(set) || !event.currentTarget.form?.reportValidity())) {
                        return
                      }
                      if (activeDictation?.target.setId === set.id) dictation.close()
                      submit({ type: 'complete-set', ...target, setId: set.id, completed: !set.completed })
                    }}
                  >
                    <svg {...iconProps}>
                      <circle cx="12" cy="12" r="9" />
                      {set.completed ? <path d="m8 12 3 3 5-6" /> : null}
                    </svg>
                  </button>
                  <button
                    type="button"
                    className={styles.iconButton}
                    aria-label={`Надиктовать подход ${index + 1}`}
                    disabled={readOnly || set.completed}
                    aria-expanded={activeDictation?.target.setId === set.id}
                    aria-controls={activeDictation?.target.setId === set.id ? dictationFormId : undefined}
                    title="Надиктовать подход"
                    onClick={(event) => {
                      if (activeDictation?.target.setId === set.id) dictation.close()
                      else dictation.start({ catalogId, setId: set.id }, event.currentTarget)
                    }}
                  >
                    {microphoneIcon}
                  </button>
                  <button
                    type="button"
                    data-remove-set=""
                    className={styles.iconButton}
                    aria-label={`Удалить подход ${index + 1}`}
                    aria-disabled={busy}
                    title="Удалить подход"
                    onClick={(event) => {
                      if (busy) return
                      event.currentTarget.focus({ preventScroll: true })
                      const removal = { setId: set.id, index }
                      if (needsSetRemovalConfirmation(set)) {
                        setConfirmation(removal)
                        dialog.current?.showModal()
                      } else {
                        removeSet(removal, false)
                      }
                    }}
                  >
                    <svg {...iconProps}>
                      <path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 10v6m4-6v6" />
                    </svg>
                  </button>
                </div>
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
      <button
        type="button"
        ref={addSetButton}
        className={styles.setAction}
        aria-disabled={busy || limitReached}
        aria-describedby={limitReached ? `${id}-set-limit` : undefined}
        onClick={(event) => {
          if (busy || limitReached) return
          event.currentTarget.focus({ preventScroll: true })
          submit({ type: 'add-set', ...target })
        }}
      >
        Добавить подход
      </button>
      {limitReached ? <p id={`${id}-set-limit`}>Максимум {maxSetCount} подходов.</p> : null}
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
          className={styles.iconButton}
          aria-label="Надиктовать заметку"
          disabled={readOnly}
          aria-expanded={noteDictation !== undefined}
          aria-controls={noteDictation ? noteDictationId : undefined}
          title="Надиктовать заметку"
          onClick={(event) => {
            if (noteDictation) dictation.close()
            else dictation.start({ catalogId }, event.currentTarget)
          }}
        >
          {microphoneIcon}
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
        <h2 id={`${id}-remove-title`}>Удалить подход?</h2>
        <p id={`${id}-remove-description`}>
          {confirmation ? `Подход ${confirmation.index + 1} в упражнении «${name}» будет удалён.` : null}
        </p>
        <form method="dialog" className={styles.dialogActions}>
          <button type="submit">Отмена</button>
          <button
            type="button"
            className={styles.confirm}
            onClick={() => {
              if (!confirmation || busy) return
              dialog.current?.close()
              removeSet(confirmation, true)
            }}
          >
            Подтвердить удаление
          </button>
        </form>
      </dialog>
    </li>
  )
}
