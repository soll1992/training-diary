import type { TWorkoutSet } from './diaryModel'

export type TSetField = 'weightKg' | 'reps'
export type TSetValues = Record<TSetField, number>

export const maxSetCount = 1000

export const createWorkoutSet = (): TWorkoutSet => ({
  id: crypto.randomUUID(),
  weightKg: null,
  reps: null,
  completed: false,
})

export const isFilledSet = ({ weightKg, reps }: TWorkoutSet) => weightKg !== null || reps !== null

export const needsSetRemovalConfirmation = (set: TWorkoutSet) => set.completed || isFilledSet(set)

export const isValidSetValue = (field: TSetField, value: number | null) =>
  value === null ||
  (field === 'weightKg' ? Number.isFinite(value) && value >= 0 : Number.isSafeInteger(value) && value > 0)

export const isValidNewSetValue = (value: number | null) => value === null || (Number.isSafeInteger(value) && value > 0)

export const canCompleteSet = ({ weightKg, reps }: TWorkoutSet) =>
  weightKg !== null && reps !== null && isValidSetValue('weightKg', weightKg) && isValidSetValue('reps', reps)

export const parseSetValue = (text: string) => {
  if (text === '') return null

  const value = Number(text)
  return /^\d+$/u.test(text) && isValidNewSetValue(value) ? value : undefined
}
