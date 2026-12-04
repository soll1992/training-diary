import { useEffect, useRef, useState } from 'react'
import { Link, useParams } from 'react-router'

import type { TWorkoutDiaryController } from '@/hooks/useWorkoutDiary'
import type { TCompletedWorkout } from '@/storage/diaryModel'

import { readCompletedWorkout, readWorkoutHistory } from '@/storage/workoutDiary'

import styles from './HistoryPage.module.scss'

type THistoryData = TCompletedWorkout[] | TCompletedWorkout | undefined
type THistoryLoad = { status: 'loading' | 'error' } | { status: 'ready'; data: THistoryData }

const dateFormat = new Intl.DateTimeFormat('ru-RU', { dateStyle: 'medium', timeStyle: 'short' })
const weightFormat = new Intl.NumberFormat('ru-RU', { maximumSignificantDigits: 17 })

const WorkoutDate = ({ completedAt }: { completedAt: number }) => (
  <time dateTime={new Date(completedAt).toISOString()}>{dateFormat.format(completedAt)}</time>
)

const HistoryList = ({ workouts }: { workouts: TCompletedWorkout[] }) =>
  workouts.length === 0 ? (
    <p>Завершённых тренировок пока нет.</p>
  ) : (
    <ol className={styles.workouts}>
      {workouts.map((workout) => (
        <li key={workout.id}>
          <Link className={styles.workoutLink} to={workout.id}>
            <strong>{workout.name}</strong> <WorkoutDate completedAt={workout.completedAt} />
          </Link>
        </li>
      ))}
    </ol>
  )

const RepeatWorkoutAction = ({ diary, historyId }: { diary: TWorkoutDiaryController; historyId: string }) => {
  const { load, write, submit, retryLoad, retryWrite } = diary
  if (load.status === 'loading') return <output>Проверяем активную тренировку…</output>
  if (load.status === 'error') {
    return (
      <>
        <p role="alert">Не удалось загрузить дневник.</p>
        <button type="button" className={styles.retry} onClick={retryLoad}>
          Повторить загрузку
        </button>
      </>
    )
  }
  if (load.data.workout) {
    return (
      <div>
        <p>Уже есть активная тренировка.</p>
        <Link className={styles.back} to="/workout">
          Продолжить текущую
        </Link>
      </div>
    )
  }
  if (write.status === 'error') {
    return (
      <>
        <p role="alert">Не удалось сохранить изменения дневника.</p>
        <button type="button" className={styles.retry} onClick={retryWrite}>
          Повторить запись
        </button>
      </>
    )
  }

  const saving = write.status === 'saving'
  const rejected =
    write.status === 'rejected' && write.action.type === 'repeat-workout' && write.action.historyId === historyId

  return (
    <div>
      {rejected ? <p role="alert">{write.message}</p> : null}
      <button
        type="button"
        className={styles.repeat}
        disabled={saving}
        onClick={() => submit({ type: 'repeat-workout', historyId })}
      >
        Повторить тренировку
      </button>
      <output className={styles.repeatStatus}>
        {saving && write.action === 'repeat-workout' ? 'Создаём копию…' : null}
      </output>
    </div>
  )
}

const WorkoutRecord = ({ workout, diary }: { workout: TCompletedWorkout; diary: TWorkoutDiaryController }) => (
  <>
    <p>
      <WorkoutDate completedAt={workout.completedAt} />
    </p>
    <RepeatWorkoutAction diary={diary} historyId={workout.id} />
    <ol className={styles.exercises}>
      {workout.exercises.map(({ catalogId, name, note, sets }) => (
        <li className={styles.exercise} key={catalogId}>
          <h2 className={styles.exerciseName}>{name}</h2>
          {note.trim() ? <p className={styles.note}>{note}</p> : null}
          <ol className={styles.sets} aria-label={`Подходы «${name}»`}>
            {sets.map(({ id, weightKg, reps, completed }) => (
              <li key={id} className={styles.set}>
                <span className={styles.setValue}>
                  Вес {weightKg === null ? '—' : `${weightFormat.format(weightKg)} кг`}
                </span>
                <span className={styles.setValue}>Повторы {reps ?? '—'}</span>
                <strong className={completed ? styles.completed : styles.incomplete}>
                  {completed ? 'Выполнен' : 'Не выполнен'}
                </strong>
              </li>
            ))}
          </ol>
        </li>
      ))}
    </ol>
  </>
)

const loadHistory = async (
  workoutId: string | undefined,
  signal: AbortSignal,
  update: (state: THistoryLoad) => void,
) => {
  try {
    const data = await (workoutId ? readCompletedWorkout(workoutId) : readWorkoutHistory())
    if (!signal.aborted) update({ status: 'ready', data })
  } catch {
    if (!signal.aborted) update({ status: 'error' })
  }
}

const HistoryContent = ({ workoutId, diary }: { workoutId?: string; diary: TWorkoutDiaryController }) => {
  const [load, setLoad] = useState<THistoryLoad>({ status: 'loading' })
  const lifecycle = useRef<AbortSignal>(null)

  useEffect(() => {
    const controller = new AbortController()
    lifecycle.current = controller.signal
    void loadHistory(workoutId, controller.signal, setLoad)
    return () => controller.abort()
  }, [workoutId])

  const data = load.status === 'ready' ? load.data : undefined
  const record = Array.isArray(data) ? undefined : data

  return (
    <div className={styles.history}>
      <h1 id="page-title">{record?.name ?? (workoutId ? 'Запись тренировки' : 'История')}</h1>
      {workoutId ? (
        <Link className={styles.back} to="/history">
          К списку тренировок
        </Link>
      ) : null}
      {load.status === 'loading' ? <p>Загрузка истории…</p> : null}
      {load.status === 'error' ? (
        <>
          <p role="alert">Не удалось загрузить историю.</p>
          <button
            type="button"
            className={styles.retry}
            onClick={() => {
              const signal = lifecycle.current
              if (!signal) return
              setLoad({ status: 'loading' })
              void loadHistory(workoutId, signal, setLoad)
            }}
          >
            Повторить загрузку
          </button>
        </>
      ) : null}
      {load.status === 'ready' && !data ? <p>Запись тренировки не найдена.</p> : null}
      {Array.isArray(data) ? <HistoryList workouts={data} /> : null}
      {record ? <WorkoutRecord workout={record} diary={diary} /> : null}
    </div>
  )
}

export const HistoryPage = ({ diary }: { diary: TWorkoutDiaryController }) => {
  const { workoutId } = useParams()
  return <HistoryContent key={workoutId} workoutId={workoutId} diary={diary} />
}
