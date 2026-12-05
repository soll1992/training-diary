import { useEffect, useRef, useState } from 'react'

import type { TWorkoutExercise } from '@/storage/diaryModel'

import type { TSpeechOutcome } from './recognizeSetSpeech'

import { recognizeSetSpeech } from './recognizeSetSpeech'

type TDictationTarget = { catalogId: string; setId?: string }
type TAttempt = { target: TDictationTarget; number: number }
type TSession = TAttempt & { opener: HTMLButtonElement; cancel?: () => void }
export type TDictationState = TAttempt & (TSpeechOutcome | { status: 'listening' })

const hasTarget = (exercises: TWorkoutExercise[], { catalogId, setId }: TDictationTarget) => {
  const exercise = exercises.find((entry) => entry.catalogId === catalogId)
  return exercise && (setId === undefined || exercise.sets.some(({ id, completed }) => id === setId && !completed))
}

export const useSetDictation = (exercises: TWorkoutExercise[]) => {
  const [state, setState] = useState<TDictationState>()
  const current = useRef<TSession>(undefined)
  const attempts = useRef(0)
  const activeAttempt = state && hasTarget(exercises, state.target) ? state.number : undefined

  useEffect(() => () => current.current?.cancel?.(), [])

  useEffect(() => {
    const session = current.current
    if (!session || session.number !== activeAttempt) return
    return () => {
      if (current.current === session) current.current = undefined
      session.cancel?.()
    }
  }, [activeAttempt])

  const start = (target: TDictationTarget, opener: HTMLButtonElement) => {
    current.current?.cancel?.()
    attempts.current += 1
    const attempt = { target, number: attempts.current }
    const session: TSession = { ...attempt, opener }
    current.current = session
    setState({ ...attempt, status: 'listening' })
    session.cancel = recognizeSetSpeech((outcome) => {
      if (current.current === session) setState({ ...attempt, ...outcome })
    })
  }

  const close = () => {
    const session = current.current
    current.current = undefined
    session?.cancel?.()
    session?.opener.focus()
    setState(undefined)
  }

  const retry = () => {
    const session = current.current
    if (session) start(session.target, session.opener)
  }

  return { state: activeAttempt === undefined ? undefined : state, start, close, retry }
}

export type TSetDictation = ReturnType<typeof useSetDictation>
