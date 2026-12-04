import { useEffect, useRef, useState } from 'react'
import { Link, useParams } from 'react-router'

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

const WorkoutRecord = ({ workout }: { workout: TCompletedWorkout }) => (
  <>
    <p>
      <WorkoutDate completedAt={workout.completedAt} />
    </p>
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

const HistoryContent = ({ workoutId }: { workoutId?: string }) => {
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
      {record ? <WorkoutRecord workout={record} /> : null}
    </div>
  )
}

export const HistoryPage = () => {
  const { workoutId } = useParams()
  return <HistoryContent key={workoutId} workoutId={workoutId} />
}
