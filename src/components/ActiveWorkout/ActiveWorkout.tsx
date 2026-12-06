import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'

import type { TWorkoutDiaryController } from '@/hooks/useWorkoutDiary'
import type { TActiveWorkout } from '@/storage/diaryModel'
import type { TWorkoutDiaryAction } from '@/storage/workoutDiary'

import { getWorkoutCompletion } from '@/storage/workoutDiary'

import styles from './ActiveWorkout.module.scss'
import { ExercisePicker } from './ExercisePicker'
import { RestCountdown } from './RestCountdown'
import { useSetDictation } from './useSetDictation'
import { WorkoutExercise } from './WorkoutExercise/WorkoutExercise'

export type TActiveWorkoutDiary = TWorkoutDiaryController & {
  load: { status: 'ready'; data: { workout: TActiveWorkout } }
}

type Props = { diary: TActiveWorkoutDiary }

const playRestSignal = (context: AudioContext) => {
  const start = context.currentTime
  const oscillator = context.createOscillator()
  const volume = context.createGain()
  oscillator.frequency.setValueAtTime(660, start)
  oscillator.frequency.setValueAtTime(880, start + 0.14)
  volume.gain.setValueAtTime(0, start)
  volume.gain.linearRampToValueAtTime(0.22, start + 0.02)
  volume.gain.exponentialRampToValueAtTime(0.001, start + 0.32)
  oscillator.connect(volume).connect(context.destination)
  oscillator.addEventListener('ended', () => volume.disconnect(), { once: true })
  oscillator.start(start)
  oscillator.stop(start + 0.33)
}

export const ActiveWorkout = ({ diary }: Props) => {
  const { write, retryWrite, submit } = diary
  const { workout, catalog } = diary.load.data
  const dictation = useSetDictation(workout.exercises)
  const [pickerOpen, setPickerOpen] = useState(false)
  const [finishAttempted, setFinishAttempted] = useState(false)
  const [restDurationDraft, setRestDurationDraft] = useState<string>()
  const pickerToggle = useRef<HTMLButtonElement>(null)
  const removalFocus = useRef<{ catalogId: string; target: HTMLElement | null }>(null)
  const deleteDialog = useRef<HTMLDialogElement>(null)
  const finishDialog = useRef<HTMLDialogElement>(null)
  const restAudio = useRef<AudioContext>(null)
  const names = new Map(catalog.map(({ id, name }) => [id, name]))
  const blocked = write.status === 'saving' || write.status === 'error'
  const editBlocked =
    blocked &&
    !['rename', 'edit-note', 'append-note', 'edit-set', 'edit-set-values', 'set-rest-duration'].includes(write.action)
  const { issue, incompleteSetIds } = getWorkoutCompletion(workout)
  const finishIssue =
    write.status === 'rejected' && write.action.type === 'finish-workout' ? write.message : finishAttempted && issue
  const finishWorkout = (confirmedSetIds: string[]) =>
    submit({ type: 'finish-workout', workoutId: workout.id, confirmedSetIds })

  const enableRestSound = () => {
    try {
      restAudio.current ??= new AudioContext()
      if (restAudio.current.state !== 'running') void restAudio.current.resume().catch(() => null)
    } catch {
      // Если звук недоступен, окончание отдыха показывает панель таймера.
    }
  }
  const submitExerciseAction = (action: TWorkoutDiaryAction) => {
    if (action.type === 'complete-set' && action.completed) enableRestSound()
    submit(action)
  }
  const signalRestCompletion = useCallback(() => {
    if ('vibrate' in navigator) navigator.vibrate(250)
    const context = restAudio.current
    if (context?.state === 'running') playRestSignal(context)
  }, [])

  useEffect(
    () => () => {
      void restAudio.current?.close().catch(() => null)
      restAudio.current = null
    },
    [],
  )

  useLayoutEffect(() => {
    const pending = removalFocus.current
    if (!pending || workout.exercises.some(({ catalogId }) => catalogId === pending.catalogId)) return

    removalFocus.current = null
    const { target } = pending
    if (!target || document.activeElement !== document.body) return

    target.focus({ preventScroll: true })
    const { top, bottom } = target.getBoundingClientRect()
    if (top < 0 || bottom > window.innerHeight) target.scrollIntoView({ block: 'nearest', behavior: 'instant' })
  }, [workout.exercises])

  return (
    <div className={styles.workout} data-saving={write.status === 'saving'}>
      <div className={styles.field}>
        <label htmlFor="workout-name">Название тренировки</label>
        <input
          id="workout-name"
          name="workoutName"
          type="text"
          placeholder="Например, Ноги"
          value={workout.name}
          readOnly={editBlocked}
          onChange={(event) => submit({ type: 'rename', workoutId: workout.id, name: event.target.value })}
        />
        <div className={styles.feedback}>
          <output>{write.status === 'saved' ? 'Сохранено' : null}</output>
          {write.status === 'rejected' &&
          (write.action.type === 'add-set' ||
            write.action.type === 'remove-set' ||
            write.action.type === 'add-exercise') ? (
            <span role="alert">{write.message}</span>
          ) : null}
          {write.status === 'saving' ? <span>Сохраняем…</span> : null}
          {write.status === 'error' ? (
            <>
              <span role="alert">
                {write.action === 'finish-workout'
                  ? 'Не удалось завершить тренировку.'
                  : 'Не удалось сохранить изменения.'}
              </span>
              <button
                type="button"
                onClick={() => {
                  if (write.action === 'complete-set') enableRestSound()
                  void retryWrite()
                }}
              >
                Повторить запись
              </button>
            </>
          ) : null}
        </div>
      </div>
      <section className={styles.rest} aria-labelledby="rest-heading">
        <h2 id="rest-heading" className={styles.exercisesHeading}>
          Отдых
        </h2>
        <div className={styles.field}>
          <label htmlFor="rest-duration">Длительность отдыха, сек.</label>
          <input
            id="rest-duration"
            name="durationSeconds"
            type="number"
            inputMode="numeric"
            required
            min={1}
            max={Number.MAX_SAFE_INTEGER}
            value={restDurationDraft ?? workout.rest.durationSeconds}
            readOnly={editBlocked}
            onChange={({ currentTarget: input }) => {
              const { value, valueAsNumber, validity } = input
              setRestDurationDraft(validity.valid && value === String(valueAsNumber) ? undefined : value)
              if (!validity.valid || valueAsNumber === workout.rest.durationSeconds) return
              submit({ type: 'set-rest-duration', workoutId: workout.id, durationSeconds: valueAsNumber })
            }}
            onBlur={() => setRestDurationDraft(undefined)}
          />
        </div>
      </section>
      <RestCountdown endsAt={workout.rest.current?.endsAt ?? null} onComplete={signalRestCompletion} />
      <section aria-labelledby="workout-exercises">
        <h2 id="workout-exercises" className={styles.exercisesHeading}>
          Упражнения
        </h2>
        {workout.exercises.length > 0 ? (
          <ol className={styles.exerciseList} aria-label="Упражнения тренировки">
            {workout.exercises.map((exercise) => (
              <WorkoutExercise
                key={exercise.catalogId}
                exercise={exercise}
                name={names.get(exercise.catalogId) ?? 'Упражнение без названия'}
                workoutId={workout.id}
                busy={blocked}
                readOnly={editBlocked}
                dictation={dictation}
                submit={submitExerciseAction}
                onRemove={(event) => {
                  const card = event.currentTarget.closest('li')
                  const target = card?.nextElementSibling?.querySelector('h3') ?? pickerToggle.current
                  removalFocus.current = { catalogId: exercise.catalogId, target }
                  card?.querySelector('h3')?.focus({ preventScroll: true })
                  submit({ type: 'remove-exercise', workoutId: workout.id, catalogId: exercise.catalogId })
                }}
              />
            ))}
          </ol>
        ) : (
          <p className={styles.muted}>Упражнений пока нет.</p>
        )}
        <button
          type="button"
          className={styles.addButton}
          ref={pickerToggle}
          aria-expanded={pickerOpen}
          aria-controls="exercise-picker"
          onClick={() => setPickerOpen((open) => !open)}
        >
          {pickerOpen ? 'Скрыть поиск' : 'Добавить упражнение'}
        </button>
        <ExercisePicker
          open={pickerOpen}
          blocked={blocked}
          catalog={catalog}
          exercises={workout.exercises}
          onAdd={(exercise) => submit({ type: 'add-exercise', workoutId: workout.id, exercise })}
          onSetHidden={(catalogId, hidden) => submit({ type: 'set-catalog-visibility', catalogId, hidden })}
        />
      </section>
      {finishIssue ? <p role="alert">{finishIssue}</p> : null}
      <button
        type="button"
        className={styles.finishButton}
        disabled={blocked}
        onClick={() => {
          setFinishAttempted(true)
          if (issue) return
          if (incompleteSetIds.length > 0) finishDialog.current?.showModal()
          else finishWorkout([])
        }}
      >
        Завершить тренировку
      </button>
      <dialog
        className={styles.dialog}
        ref={finishDialog}
        aria-labelledby="finish-workout-title"
        aria-describedby="finish-workout-description"
      >
        <h2 id="finish-workout-title">Завершить тренировку?</h2>
        <p id="finish-workout-description">Есть невыполненные подходы. Они сохранятся в истории без отметок.</p>
        <form method="dialog" className={styles.dialogActions}>
          <button type="submit">Продолжить тренировку</button>
          <button
            type="button"
            className={styles.finishButton}
            onClick={() => {
              finishDialog.current?.close()
              finishWorkout(incompleteSetIds)
            }}
          >
            Подтвердить завершение
          </button>
        </form>
      </dialog>
      <button
        type="button"
        className={styles.deleteButton}
        disabled={blocked}
        onClick={() => deleteDialog.current?.showModal()}
      >
        Удалить тренировку
      </button>
      <dialog
        className={styles.dialog}
        ref={deleteDialog}
        aria-labelledby="delete-workout-title"
        aria-describedby="delete-workout-description"
      >
        <h1 id="delete-workout-title">Удалить тренировку?</h1>
        <p id="delete-workout-description">Упражнения останутся в каталоге.</p>
        <form method="dialog" className={styles.dialogActions}>
          <button type="submit">Отмена</button>
          <button
            type="button"
            className={styles.confirmButton}
            onClick={() => {
              deleteDialog.current?.close()
              submit({ type: 'remove-workout', workoutId: workout.id })
            }}
          >
            Подтвердить удаление
          </button>
        </form>
      </dialog>
    </div>
  )
}
