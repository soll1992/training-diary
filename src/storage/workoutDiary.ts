import type { TActiveWorkout, TCatalogExercise, TWorkoutExercise } from './diaryModel'

import { openDiaryDatabase } from './diaryDatabase'

type TExerciseSelection = { id: string } | { name: string }

export type TWorkoutDiaryAction =
  | { type: 'create' }
  | { type: 'rename'; workoutId: string; name: string }
  | { type: 'add-exercise'; workoutId: string; exercise: TExerciseSelection }
  | { type: 'remove-exercise'; workoutId: string; catalogId: string }
  | { type: 'remove-workout'; workoutId: string }

type TWorkoutDiary = { workout: TActiveWorkout | undefined; catalog: TCatalogExercise[] }

const stores = ['activeWorkout', 'catalog'] as const
export const compactExerciseName = (name: string) => name.trim().replaceAll(/\s+/gu, ' ')

export const normalizeExerciseName = (name: string) => compactExerciseName(name).toLowerCase()

const emptyExercise = (catalogId: string): TWorkoutExercise => ({
  catalogId,
  note: '',
  sets: [{ id: crypto.randomUUID(), weightKg: null, reps: null, completed: false }],
})

const findOrCreateExercise = (selection: TExerciseSelection, catalog: TCatalogExercise[]) => {
  if ('id' in selection) {
    const exercise = catalog.find(({ id }) => id === selection.id)
    if (!exercise) throw new Error('Упражнение не найдено в каталоге')

    return { exercise, created: false }
  }

  const name = compactExerciseName(selection.name)
  if (!name) throw new Error('Введите название упражнения')

  const normalized = normalizeExerciseName(name)
  const existing = catalog.find((exercise) => normalizeExerciseName(exercise.name) === normalized)
  return existing
    ? { exercise: existing, created: false }
    : { exercise: { id: crypto.randomUUID(), name }, created: true }
}

const removeExercise = (workout: TActiveWorkout, catalogId: string): TActiveWorkout => {
  const removed = workout.exercises.find((exercise) => exercise.catalogId === catalogId)
  const endsRest = removed?.sets.some(({ id }) => id === workout.rest.current?.setId)

  return {
    ...workout,
    exercises: workout.exercises.filter((exercise) => exercise.catalogId !== catalogId),
    rest: endsRest ? { ...workout.rest, current: null } : workout.rest,
  }
}

const withDatabase = async <T>(run: (database: Awaited<ReturnType<typeof openDiaryDatabase>>) => Promise<T>) => {
  const database = await openDiaryDatabase()
  try {
    return await run(database)
  } finally {
    database.close()
  }
}

export const readWorkoutDiary = () =>
  withDatabase((database) =>
    database.read(stores, async ({ activeWorkout, catalog }) => {
      const [workout, exercises] = await Promise.all([activeWorkout.get(), catalog.list()])
      return { workout, catalog: exercises }
    }),
  )

export const writeWorkoutDiary = (action: TWorkoutDiaryAction): Promise<TWorkoutDiary> =>
  withDatabase((database) =>
    database.transaction(stores, async ({ activeWorkout, catalog }) => {
      const exercises = await catalog.list()

      if (action.type === 'create') {
        const { workout } = await activeWorkout.create()
        return { workout, catalog: exercises }
      }

      const workout = await activeWorkout.get()
      if (workout?.id !== action.workoutId) throw new Error('Активная тренировка изменилась')

      if (action.type === 'remove-workout') {
        await activeWorkout.remove(workout.id)
        return { workout: undefined, catalog: exercises }
      }

      if (action.type === 'rename') {
        const updated = { ...workout, name: action.name }
        await activeWorkout.save(updated)
        return { workout: updated, catalog: exercises }
      }

      if (action.type === 'remove-exercise') {
        const updated = removeExercise(workout, action.catalogId)
        await activeWorkout.save(updated)
        return { workout: updated, catalog: exercises }
      }

      const { exercise, created } = findOrCreateExercise(action.exercise, exercises)
      if (workout.exercises.some(({ catalogId }) => catalogId === exercise.id)) {
        return { workout, catalog: exercises }
      }

      const updated = { ...workout, exercises: [...workout.exercises, emptyExercise(exercise.id)] }
      if (created) await catalog.put(exercise)
      await activeWorkout.save(updated)
      return { workout: updated, catalog: created ? [...exercises, exercise] : exercises }
    }),
  )
