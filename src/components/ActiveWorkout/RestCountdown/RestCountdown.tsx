import { useCallback, useSyncExternalStore } from 'react'

type Props = { endsAt: number }

const millisecondsLeft = (endsAt: number) => Math.max(0, endsAt - Date.now())

const formatCountdown = (seconds: number) => {
  const minutes = Math.floor(seconds / 60)
  const remainder = String(seconds % 60).padStart(2, '0')
  return `${minutes}:${remainder}`
}

export const RestCountdown = ({ endsAt }: Props) => {
  const subscribe = useCallback(
    (notify: () => void) => {
      let timeout: ReturnType<typeof setTimeout> | undefined
      const update = () => {
        clearTimeout(timeout)
        const remaining = millisecondsLeft(endsAt)
        if (remaining > 0 && !document.hidden) timeout = setTimeout(update, remaining % 1000 || 1000)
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
    [endsAt],
  )
  const seconds = useSyncExternalStore(subscribe, () => Math.ceil(millisecondsLeft(endsAt) / 1000))

  return (
    <div>
      {seconds > 0 ? (
        <span role="timer" aria-label="Осталось отдыхать">
          {formatCountdown(seconds)}
        </span>
      ) : null}
      <span aria-live="polite">{seconds === 0 ? 'Отдых завершён' : null}</span>
    </div>
  )
}
