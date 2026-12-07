import { useEffect, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router'

import type { TDiaryBackup } from '@/storage/diaryBackup'
import type { TWorkoutDiaryAction, TWorkoutEdit } from '@/storage/workoutDiary'

import { replaceDiaryWithBackup } from '@/storage/diaryBackup'
import { applyWorkoutEdit, isWorkoutEdit, readWorkoutDiary, writeWorkoutDiary } from '@/storage/workoutDiary'

type TWorkoutDiary = Awaited<ReturnType<typeof readWorkoutDiary>>
type TLoadState = { status: 'loading' } | { status: 'error' } | { status: 'ready'; data: TWorkoutDiary }
type TWriteState =
  | { status: 'idle' | 'saved' }
  | { status: 'saving' | 'error'; action: TWorkoutDiaryAction['type'] }
  | { status: 'rejected'; action: TWorkoutDiaryAction; message: string }

const editKey = (action: TWorkoutEdit) => {
  const { type, workoutId } = action
  if (type === 'append-note') return
  if (type === 'rename' || type === 'set-rest-duration') return JSON.stringify([type, workoutId])
  if (type === 'edit-note') return JSON.stringify([type, workoutId, action.catalogId])
  if (type === 'edit-set-values') return JSON.stringify([type, workoutId, action.catalogId, action.setId])
  return JSON.stringify([type, workoutId, action.catalogId, action.setId, action.field])
}

const loadDiary = (update: (state: TLoadState) => void) =>
  readWorkoutDiary()
    .then((data) => update({ status: 'ready', data }))
    .catch(() => update({ status: 'error' }))

export const useWorkoutDiary = () => {
  const [stored, setStored] = useState<TLoadState>({ status: 'loading' })
  const [write, setWrite] = useState<TWriteState>({ status: 'idle' })
  const [historyRevision, setHistoryRevision] = useState(0)
  const [queue, setQueue] = useState<TWorkoutDiaryAction[]>([])
  const pending = useRef<TWorkoutDiaryAction[]>([])
  const writing = useRef(false)
  const replacingBackup = useRef(false)
  const { pathname } = useLocation()
  const visiblePath = useRef(pathname)
  const navigate = useNavigate()
  const edits = queue.filter((action) => isWorkoutEdit(action))
  const load =
    stored.status === 'ready' && stored.data.workout && edits.length > 0
      ? {
          ...stored,
          data: {
            ...stored.data,
            workout: edits.reduce((workout, edit) => applyWorkoutEdit(workout, edit), stored.data.workout),
          },
        }
      : stored

  const updateQueue = (actions: TWorkoutDiaryAction[]) => {
    pending.current = actions
    setQueue(actions)
  }

  useEffect(() => {
    visiblePath.current = pathname
  }, [pathname])

  useEffect(() => {
    let active = true

    void loadDiary((state) => {
      if (active) setStored(state)
    })

    return () => {
      active = false
    }
  }, [])

  const retryLoad = () => {
    if (replacingBackup.current) return
    setStored({ status: 'loading' })
    void loadDiary(setStored)
  }

  const navigateAfterWrite = (action: TWorkoutDiaryAction) => {
    const path = visiblePath.current
    if (action.type === 'create' && path === '/') void navigate('/workout')
    if (action.type === 'repeat-workout' && (path === '/' || path === `/history/${action.historyId}`)) {
      void navigate('/workout')
    }
    if (action.type === 'remove-workout' && path === '/workout') void navigate('/', { replace: true })
    if (action.type === 'finish-workout' || action.type === 'delete-history-workout') {
      setHistoryRevision((revision) => revision + 1)
    }
    if (action.type === 'finish-workout' && path === '/workout') {
      void navigate(`/history/${action.workoutId}`, { replace: true })
    }
  }

  const retryWrite = async () => {
    if (replacingBackup.current || writing.current || pending.current.length === 0) return
    writing.current = true

    try {
      for (let [action] = pending.current; action; [action] = pending.current) {
        setWrite({ status: 'saving', action: action.type })
        const { writeIssue, ...data } = await writeWorkoutDiary(action)
        setStored({ status: 'ready', data })

        // Пока идёт запись, в очереди может появиться более свежая правка того же поля.
        if (pending.current[0] !== action) continue
        updateQueue(pending.current.slice(1))
        if (writeIssue) {
          setWrite({ status: 'rejected', action, message: writeIssue })
          writing.current = false
          return
        }
        navigateAfterWrite(action)
      }

      setWrite({ status: 'saved' })
    } catch {
      const [action] = pending.current
      if (action?.type === 'repeat-workout' || action?.type === 'delete-history-workout') {
        updateQueue([])
        const message =
          action.type === 'repeat-workout'
            ? 'Не удалось создать копию. Попробуйте ещё раз.'
            : 'Не удалось удалить тренировку.'
        setWrite({ status: 'rejected', action, message })
      } else if (action) {
        setWrite({ status: 'error', action: action.type })
      }
    }

    writing.current = false
  }

  const submit = (action: TWorkoutDiaryAction) => {
    if (replacingBackup.current) return
    const [first] = pending.current
    if (first && (!isWorkoutEdit(first) || !isWorkoutEdit(action))) return

    const last = pending.current.at(-1)
    const replacesLast =
      action.type !== 'append-note' &&
      last &&
      isWorkoutEdit(last) &&
      isWorkoutEdit(action) &&
      editKey(last) === editKey(action)
    const queued = replacesLast ? pending.current.slice(0, -1) : pending.current
    updateQueue([...queued, action])
    void retryWrite()
  }

  const restoreBackup = async (backup: TDiaryBackup) => {
    if (replacingBackup.current || writing.current || stored.status === 'loading') {
      throw new Error('Дождитесь загрузки и сохранения дневника.')
    }
    replacingBackup.current = true
    setStored({ status: 'loading' })

    try {
      await replaceDiaryWithBackup(backup)
    } catch (error) {
      setStored(stored)
      replacingBackup.current = false
      throw error
    }

    updateQueue([])
    setWrite({ status: 'idle' })
    setStored({ status: 'ready', data: { workout: backup.activeWorkout ?? undefined, catalog: backup.catalog } })
    setHistoryRevision((revision) => revision + 1)
    replacingBackup.current = false
  }

  return {
    load,
    write,
    hasPendingWrites: queue.length > 0,
    retryLoad,
    retryWrite,
    submit,
    historyRevision,
    restoreBackup,
  }
}

export type TWorkoutDiaryController = ReturnType<typeof useWorkoutDiary>
