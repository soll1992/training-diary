import type { TActiveWorkout, TCompletedWorkout, TWorkoutExercise, TWorkoutRest, TWorkoutSet } from './diaryModel'

import { canCompleteSet, isValidSetValue, maxSetCount } from './workoutSets'

const invalidStructure = (): never => {
  throw new Error('В копии есть некорректные данные, повторяющиеся идентификаторы или неизвестные ссылки.')
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value)

const isId = (value: unknown): value is string => typeof value === 'string' && value.trim().length > 0
const isDate = (value: unknown): value is number =>
  typeof value === 'number' && Number.isSafeInteger(value) && Math.abs(value) <= 8.64e15
const isNullableNumber = (value: unknown): value is number | null => value === null || typeof value === 'number'

const parseList = <T>(value: unknown, parse: (entry: unknown) => T): T[] => {
  if (!Array.isArray(value)) return invalidStructure()
  return value.map((entry) => parse(entry))
}

const uniqueIds = (ids: string[]) => {
  const unique = new Set(ids)
  if (unique.size !== ids.length) return invalidStructure()
  return unique
}

const parseCatalogExercise = (value: unknown, supportsHidden: boolean) => {
  if (!isRecord(value) || !isId(value.id) || typeof value.name !== 'string' || !value.name.trim()) {
    return invalidStructure()
  }
  const { id, name, hidden } = value
  if (!supportsHidden || hidden === undefined) return { id, name }
  if (typeof hidden !== 'boolean') return invalidStructure()
  return { id, name, hidden }
}

const parseSet = (value: unknown): TWorkoutSet => {
  if (!isRecord(value)) return invalidStructure()
  const { id, weightKg, reps, completed } = value
  if (!isId(id) || !isNullableNumber(weightKg) || !isNullableNumber(reps) || typeof completed !== 'boolean') {
    return invalidStructure()
  }
  const set = { id, weightKg, reps, completed }
  if (!isValidSetValue('weightKg', weightKg) || !isValidSetValue('reps', reps) || (completed && !canCompleteSet(set))) {
    return invalidStructure()
  }
  return set
}

const parseExercise = (value: unknown, allowEmptySets: boolean): TWorkoutExercise => {
  if (!isRecord(value) || !isId(value.catalogId) || typeof value.note !== 'string') return invalidStructure()
  const sets = parseList(value.sets, parseSet)
  if ((!allowEmptySets && sets.length === 0) || sets.length > maxSetCount) return invalidStructure()
  return { catalogId: value.catalogId, note: value.note, sets }
}

const parseWorkout = (value: Record<string, unknown>) => {
  const { id, name, startedAt } = value
  if (!isId(id) || !/^[\w-]+$/u.test(id) || typeof name !== 'string' || !isDate(startedAt)) return invalidStructure()
  return { id, name, startedAt }
}

const parseRest = (value: unknown, exercises: TWorkoutExercise[]): TWorkoutRest => {
  if (!isRecord(value)) return invalidStructure()
  const { durationSeconds, current } = value
  if (typeof durationSeconds !== 'number' || !Number.isSafeInteger(durationSeconds) || durationSeconds < 1) {
    return invalidStructure()
  }
  if (current === null) return { durationSeconds, current }
  if (
    !isRecord(current) ||
    !isId(current.setId) ||
    typeof current.endsAt !== 'number' ||
    !Number.isInteger(current.endsAt)
  ) {
    return invalidStructure()
  }
  const { setId, endsAt } = current
  if (!exercises.some(({ sets }) => sets.some(({ id, completed }) => id === setId && completed))) {
    return invalidStructure()
  }
  return { durationSeconds, current: { setId, endsAt } }
}

const parseActiveWorkout = (value: unknown, allowEmptySets: boolean): TActiveWorkout | null => {
  if (value === null) return null
  if (!isRecord(value)) return invalidStructure()
  const workout = parseWorkout(value)
  const exercises = parseList(value.exercises, (exercise) => parseExercise(exercise, allowEmptySets))
  return { ...workout, exercises, rest: parseRest(value.rest, exercises) }
}

const parseCompletedExercise = (value: unknown, allowEmptySets: boolean) => {
  if (!isRecord(value) || typeof value.name !== 'string' || !value.name.trim()) return invalidStructure()
  return { ...parseExercise(value, allowEmptySets), name: value.name }
}

const parseCompletedWorkout = (value: unknown, allowEmptySets: boolean): TCompletedWorkout => {
  if (!isRecord(value) || !isDate(value.completedAt)) return invalidStructure()
  const workout = parseWorkout(value)
  const exercises = parseList(value.exercises, (exercise) => parseCompletedExercise(exercise, allowEmptySets))
  if (!workout.name.trim() || !exercises.some(({ sets }) => sets.some(({ completed }) => completed))) {
    return invalidStructure()
  }
  return { ...workout, exercises, completedAt: value.completedAt }
}

const parsePhoto = (value: unknown) => {
  if (
    !isRecord(value) ||
    !isId(value.catalogId) ||
    value.mimeType !== 'image/jpeg' ||
    typeof value.base64 !== 'string'
  ) {
    throw new Error('В копии ожидается фото JPEG в Base64.')
  }
  return { catalogId: value.catalogId, base64: value.base64 }
}

export const validateBackup = (value: unknown) => {
  if (!isRecord(value)) return invalidStructure()
  const { schemaVersion } = value
  if (schemaVersion !== 1 && schemaVersion !== 2) throw new Error('Поддерживаются версии 1 и 2 резервной копии.')

  const versionTwo = schemaVersion === 2
  const catalog = parseList(value.catalog, (exercise) => parseCatalogExercise(exercise, versionTwo))
  const photos = parseList(value.photos, parsePhoto)
  const activeWorkout = parseActiveWorkout(value.activeWorkout, versionTwo)
  const history = parseList(value.history, (workout) => parseCompletedWorkout(workout, versionTwo))
  const catalogIds = uniqueIds(catalog.map(({ id }) => id))
  const photoIds = uniqueIds(photos.map(({ catalogId }) => catalogId))
  const workouts = activeWorkout ? [activeWorkout, ...history] : history
  uniqueIds(workouts.map(({ id }) => id))
  uniqueIds(workouts.flatMap(({ exercises }) => exercises.flatMap(({ sets }) => sets.map(({ id }) => id))))

  for (const { exercises } of workouts) {
    const exerciseIds = uniqueIds(exercises.map(({ catalogId }) => catalogId))
    if ([...exerciseIds].some((id) => !catalogIds.has(id))) return invalidStructure()
  }
  if ([...photoIds].some((id) => !catalogIds.has(id))) return invalidStructure()

  return { catalog, photos, activeWorkout, history }
}
