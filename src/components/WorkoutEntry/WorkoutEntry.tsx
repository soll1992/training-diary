import { Link } from 'react-router'

import type { TWorkoutDiaryController } from '@/hooks/useWorkoutDiary'

import styles from './WorkoutEntry.module.scss'

type Props = { diary: TWorkoutDiaryController }

export const WorkoutEntry = ({ diary: { load, write, retryLoad, retryWrite, submit } }: Props) => {
  if (load.status === 'loading') return <p>Загрузка дневника…</p>

  if (load.status === 'error') {
    return (
      <div className={styles.entry}>
        <p role="alert">Не удалось загрузить дневник.</p>
        <button className={styles.action} type="button" onClick={retryLoad}>
          Повторить загрузку
        </button>
      </div>
    )
  }

  if (load.data.workout) {
    return (
      <div className={styles.entry}>
        <p>{load.data.workout.name.trim() || 'Тренировка без названия'}</p>
        <Link className={styles.action} to="/workout">
          Продолжить
        </Link>
      </div>
    )
  }

  return (
    <div className={styles.entry}>
      {write.status === 'rejected' && write.action.type === 'finish-workout' ? (
        <p role="alert">{write.message}</p>
      ) : null}
      {write.status === 'error' ? (
        <>
          <p role="alert">Не удалось создать тренировку.</p>
          <button className={styles.action} type="button" onClick={retryWrite}>
            Повторить запись
          </button>
        </>
      ) : (
        <button
          className={styles.action}
          type="button"
          disabled={write.status === 'saving'}
          onClick={() => submit({ type: 'create' })}
        >
          {write.status === 'saving' ? 'Создаём тренировку…' : 'Новая тренировка'}
        </button>
      )}
    </div>
  )
}
