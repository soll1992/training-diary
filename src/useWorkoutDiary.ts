import { useEffect, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router'

import type { TWorkoutDiaryAction } from './storage/workoutDiary'

import { readWorkoutDiary, writeWorkoutDiary } from './storage/workoutDiary'

type TWorkoutDiary = Awaited<ReturnType<typeof readWorkoutDiary>>
type TLoadState = { status: 'loading' } | { status: 'error' } | { status: 'ready'; data: TWorkoutDiary }
type TWriteState = { status: 'idle' | 'saved' } | { status: 'saving' | 'error'; action: TWorkoutDiaryAction['type'] }

const loadDiary = (update: (state: TLoadState) => void) =>
  readWorkoutDiary()
    .then((data) => update({ status: 'ready', data }))
    .catch(() => update({ status: 'error' }))

export const useWorkoutDiary = () => {
  const [load, setLoad] = useState<TLoadState>({ status: 'loading' })
  const [write, setWrite] = useState<TWriteState>({ status: 'idle' })
  const [draftName, setDraftName] = useState<string>()
  const pending = useRef<TWorkoutDiaryAction | null>(null)
  const writing = useRef(false)
  const { pathname } = useLocation()
  const visiblePath = useRef(pathname)
  const navigate = useNavigate()

  useEffect(() => {
    visiblePath.current = pathname
  }, [pathname])

  useEffect(() => {
    let active = true

    void loadDiary((state) => {
      if (active) setLoad(state)
    })

    return () => {
      active = false
    }
  }, [])

  const retryLoad = () => {
    setLoad({ status: 'loading' })
    void loadDiary(setLoad)
  }

  const retryWrite = async () => {
    if (writing.current || !pending.current) return

    writing.current = true
    setWrite({ status: 'saving', action: pending.current.type })

    try {
      while (pending.current) {
        const action: TWorkoutDiaryAction = pending.current
        const data = await writeWorkoutDiary(action)
        setLoad({ status: 'ready', data })

        // Пока идёт запись названия, пользователь может ввести следующее значение.
        if (pending.current !== action) continue

        pending.current = null
        setDraftName(undefined)
        if (action.type === 'create' && visiblePath.current === '/') void navigate('/workout')
        if (action.type === 'remove-workout' && visiblePath.current === '/workout') {
          void navigate('/', { replace: true })
        }
      }

      setWrite({ status: 'saved' })
    } catch {
      if (pending.current) setWrite({ status: 'error', action: pending.current.type })
    }

    writing.current = false
  }

  const submit = (action: TWorkoutDiaryAction) => {
    if (pending.current && (action.type !== 'rename' || pending.current.type !== 'rename')) return

    if (action.type === 'rename') setDraftName(action.name)
    pending.current = action
    void retryWrite()
  }

  return { load, write, draftName, retryLoad, retryWrite, submit }
}

export type TWorkoutDiaryController = ReturnType<typeof useWorkoutDiary>
