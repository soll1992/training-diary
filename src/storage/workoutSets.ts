import type { TWorkoutSet } from './diaryModel'

export type TSetField = 'weightKg' | 'reps'
export type TSetValues = Record<TSetField, number>

export type TSetPlan = Pick<TWorkoutSet, TSetField> & {
  count: number
  confirmedSetIds: string[]
}

export const maxSetCount = 1000

export const createWorkoutSet = (): TWorkoutSet => ({
  id: crypto.randomUUID(),
  weightKg: null,
  reps: null,
  completed: false,
})

export const minimumSetCount = (sets: TWorkoutSet[]) => Math.max(1, sets.filter(({ completed }) => completed).length)

const setsToRemove = (sets: TWorkoutSet[], count: number) => {
  const difference = sets.length - count
  return difference > 0 ? sets.filter(({ completed }) => !completed).slice(-difference) : []
}

const isFilled = ({ weightKg, reps }: TWorkoutSet) => weightKg !== null || reps !== null

export const filledSetsToRemove = (sets: TWorkoutSet[], count: number) =>
  setsToRemove(sets, count).filter((set) => isFilled(set))

export const isValidSetValue = (field: TSetField, value: number | null) =>
  value === null ||
  (field === 'weightKg' ? Number.isFinite(value) && value >= 0 : Number.isSafeInteger(value) && value > 0)

export const canCompleteSet = ({ weightKg, reps }: TWorkoutSet) =>
  weightKg !== null && reps !== null && isValidSetValue('weightKg', weightKg) && isValidSetValue('reps', reps)

export const parseSetValue = (field: TSetField, input: string) => {
  const text = input.trim()
  if (text === '') return null

  const pattern = field === 'weightKg' ? /^(?:\d+(?:[.,]\d+)?|[.,]\d+)$/u : /^\d+$/u
  const value = Number(text.replace(',', '.'))
  return pattern.test(text) && isValidSetValue(field, value) ? value : undefined
}

export const applySetPlan = (sets: TWorkoutSet[], { count, weightKg, reps, confirmedSetIds }: TSetPlan) => {
  if (!Number.isSafeInteger(count) || count < minimumSetCount(sets) || count > maxSetCount) {
    throw new Error('Недопустимое количество подходов')
  }
  if (!isValidSetValue('weightKg', weightKg) || !isValidSetValue('reps', reps)) {
    throw new Error('Недопустимые значения подхода')
  }

  const removed = setsToRemove(sets, count)
  if (removed.some((set) => isFilled(set) && !confirmedSetIds.includes(set.id))) {
    throw new Error('Нужно подтвердить удаление заполненных подходов')
  }

  const removedIds = new Set(removed.map(({ id }) => id))
  const kept = sets.filter(({ id }) => !removedIds.has(id))
  const added = Array.from({ length: count - kept.length }, () => createWorkoutSet())
  return [...kept, ...added].map((set) =>
    set.completed ? set : { ...set, weightKg: weightKg ?? set.weightKg, reps: reps ?? set.reps },
  )
}
