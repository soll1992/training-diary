import { useCallback, useSyncExternalStore } from 'react'

import styles from './RestCountdown.module.scss'

type Props = { endsAt: number | null; onComplete: () => void }

const millisecondsLeft = (endsAt: number) => Math.max(0, endsAt - Date.now())

const formatCountdown = (seconds: number) => {
  const minutes = Math.floor(seconds / 60)
  const remainder = String(seconds % 60).padStart(2, '0')
  return `${minutes}:${remainder}`
}

export const RestCountdown = ({ endsAt, onComplete }: Props) => {
  const subscribe = useCallback(
    (notify: () => void) => {
      let timeout: ReturnType<typeof setTimeout> | undefined
      let running = endsAt !== null && millisecondsLeft(endsAt) > 0
      const update = () => {
        clearTimeout(timeout)
        if (endsAt === null || document.hidden) return

        const remaining = millisecondsLeft(endsAt)
        if (remaining > 0) {
          timeout = setTimeout(update, remaining % 1000 || 1000)
        } else if (running) {
          running = false
          onComplete()
        }
        notify()
      }

      update()
      document.addEventListener('visibilitychange', update)
      window.addEventListener('pageshow', update)
      return () => {
        clearTimeout(timeout)
        document.removeEventListener('visibilitychange', update)
        window.removeEventListener('pageshow', update)
      }
    },
    [endsAt, onComplete],
  )
  const seconds = useSyncExternalStore(subscribe, () =>
    endsAt === null ? null : Math.ceil(millisecondsLeft(endsAt) / 1000),
  )

  return (
    <div className={styles.panel} data-active={seconds !== null} data-completed={seconds === 0}>
      {seconds === null ? <span>Таймер отдыха не запущен</span> : null}
      {seconds !== null && seconds > 0 ? (
        <>
          <span aria-hidden="true">Отдых</span>
          <span className={styles.time} role="timer" aria-label="Осталось отдыхать">
            {formatCountdown(seconds)}
          </span>
        </>
      ) : null}
      <span aria-live="polite">{seconds === 0 ? 'Отдых завершён' : null}</span>
    </div>
  )
}
