import { useRef, useState } from 'react'

import type { TActiveWorkout, TCatalogExercise } from '@/storage/diaryModel'
import type { TWorkoutDiaryController } from '@/useWorkoutDiary'

import { WorkoutEntry } from '@/components/WorkoutEntry'

import { ExercisePicker } from './ExercisePicker'
import styles from './WorkoutPage.module.scss'

type Props = { diary: TWorkoutDiaryController }
type TActiveWorkoutProps = Props & { workout: TActiveWorkout; catalog: TCatalogExercise[] }

const ActiveWorkout = ({ diary: { draftName, write, retryWrite, submit }, workout, catalog }: TActiveWorkoutProps) => {
  const [pickerOpen, setPickerOpen] = useState(false)
  const pickerToggle = useRef<HTMLButtonElement>(null)
  const deleteDialog = useRef<HTMLDialogElement>(null)
  const names = new Map(catalog.map(({ id, name }) => [id, name]))
  const blocked = write.status === 'saving' || write.status === 'error'
  const renameBlocked = blocked && write.action !== 'rename'

  return (
    <div className={styles.workout}>
      <div className={styles.field}>
        <label htmlFor="workout-name">Название тренировки</label>
        <input
          id="workout-name"
          name="workoutName"
          type="text"
          placeholder="Например, Ноги"
          value={draftName ?? workout.name}
          readOnly={renameBlocked}
          onChange={(event) => submit({ type: 'rename', workoutId: workout.id, name: event.target.value })}
        />
        <div className={styles.feedback}>
          <output>{write.status === 'saved' ? 'Сохранено' : null}</output>
          {write.status === 'saving' ? <span>Сохраняем…</span> : null}
          {write.status === 'error' ? (
            <>
              <span role="alert">Не удалось сохранить изменения.</span>
              <button type="button" onClick={retryWrite}>
                Повторить запись
              </button>
            </>
          ) : null}
        </div>
      </div>
      <section aria-labelledby="workout-exercises">
        <h2 id="workout-exercises" className={styles.exercisesHeading}>
          Упражнения
        </h2>
        {workout.exercises.length > 0 ? (
          <ol className={styles.exerciseList} aria-label="Упражнения тренировки">
            {workout.exercises.map(({ catalogId }) => {
              const name = names.get(catalogId) ?? 'Упражнение без названия'

              return (
                <li className={styles.exerciseItem} key={catalogId}>
                  <h3 className={styles.exerciseName}>{name}</h3>
                  <button
                    type="button"
                    aria-label={`Удалить «${name}»`}
                    disabled={blocked}
                    onClick={() => {
                      pickerToggle.current?.focus()
                      submit({ type: 'remove-exercise', workoutId: workout.id, catalogId })
                    }}
                  >
                    Удалить
                  </button>
                </li>
              )
            })}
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
        />
      </section>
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

export const WorkoutPage = ({ diary }: Props) => {
  const data = diary.load.status === 'ready' ? diary.load.data : undefined

  return (
    <>
      <h1 id="page-title">Тренировка</h1>
      {data?.workout ? (
        <ActiveWorkout key={data.workout.id} diary={diary} workout={data.workout} catalog={data.catalog} />
      ) : (
        <WorkoutEntry diary={diary} />
      )}
    </>
  )
}
