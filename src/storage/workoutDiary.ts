import type { TActiveWorkout, TCatalogExercise, TCompletedWorkout, TWorkoutExercise, TWorkoutSet } from './diaryModel'
import type { TSetField, TSetValues } from './workoutSets'

import { openDiaryDatabase } from './diaryDatabase'
import { createActiveWorkout } from './diaryModel'
import {
  canCompleteSet,
  createWorkoutSet,
  isFilledSet,
  isValidNewSetValue,
  maxSetCount,
  needsSetRemovalConfirmation,
} from './workoutSets'

type TExerciseSelection = { id: string } | { name: string }
type TExerciseTarget = { workoutId: string; catalogId: string }
type TSetCompletion = { type: 'complete-set'; setId: string; completed: boolean } & TExerciseTarget
type TSetChange = ({ type: 'add-set' } | { type: 'remove-set'; setId: string; confirmed: boolean }) & TExerciseTarget
type TFinishWorkout = { type: 'finish-workout'; workoutId: string; confirmedSetIds: string[] }

export type TWorkoutEdit =
  | { type: 'rename'; workoutId: string; name: string }
  | ({ type: 'edit-note'; note: string } & TExerciseTarget)
  | ({ type: 'append-note'; text: string } & TExerciseTarget)
  | ({ type: 'edit-set'; setId: string; field: TSetField; value: number | null } & TExerciseTarget)
  | ({ type: 'edit-set-values'; setId: string; values: TSetValues } & TExerciseTarget)

export type TWorkoutDiaryAction =
  | { type: 'set-catalog-visibility'; catalogId: string; hidden: boolean }
  | { type: 'create' }
  | { type: 'repeat-workout'; historyId: string }
  | { type: 'delete-history-workout'; historyId: string }
  | TWorkoutEdit
  | TSetCompletion
  | { type: 'set-rest-duration'; workoutId: string; durationSeconds: number }
  | TSetChange
  | { type: 'add-exercise'; workoutId: string; exercise: TExerciseSelection }
  | { type: 'remove-exercise'; workoutId: string; catalogId: string }
  | { type: 'remove-workout'; workoutId: string }
  | TFinishWorkout

type TWorkoutDiary = { workout: TActiveWorkout | undefined; catalog: TCatalogExercise[] }
type TWorkoutDiaryWrite = TWorkoutDiary & { writeIssue?: string }

const stores = ['activeWorkout', 'catalog'] as const
export const compactExerciseName = (name: string) => name.trim().replaceAll(/\s+/gu, ' ')

export const normalizeExerciseName = (name: string) => compactExerciseName(name).toLowerCase()

const newestFirst = (left: TCompletedWorkout, right: TCompletedWorkout) =>
  right.completedAt - left.completedAt || right.startedAt - left.startedAt

const copySetValues = ({ weightKg, reps }: TWorkoutSet) => ({ ...createWorkoutSet(), weightKg, reps })

const startExercise = (catalogId: string, history: TCompletedWorkout[]): TWorkoutExercise => {
  const previous = history
    .toSorted(newestFirst)
    .find(({ exercises }) => exercises.some((exercise) => exercise.catalogId === catalogId))
    ?.exercises.find((exercise) => exercise.catalogId === catalogId)
  const copied = previous?.sets.filter(({ completed }) => completed).map((set) => copySetValues(set))

  return { catalogId, note: '', sets: copied?.length ? copied : Array.from({ length: 3 }, createWorkoutSet) }
}

export const getWorkoutCompletion = (workout: TActiveWorkout) => {
  const sets = workout.exercises.flatMap((exercise) => exercise.sets)
  const incompleteSetIds = sets.filter((set) => !set.completed && isFilledSet(set)).map(({ id }) => id)
  if (!workout.name.trim()) return { issue: 'Введите название тренировки', incompleteSetIds }
  if (!sets.some(({ completed }) => completed)) {
    return { issue: 'Отметьте хотя бы один выполненный подход', incompleteSetIds }
  }
  return { issue: null, incompleteSetIds }
}

const snapshotWorkout = (workout: TActiveWorkout, catalog: TCatalogExercise[]): TCompletedWorkout => {
  const names = new Map(catalog.map(({ id, name }) => [id, name]))
  return {
    id: workout.id,
    name: workout.name.trim(),
    startedAt: workout.startedAt,
    completedAt: Date.now(),
    exercises: workout.exercises.map((exercise) => ({
      ...exercise,
      name: names.get(exercise.catalogId) ?? 'Упражнение без названия',
      sets: exercise.sets.filter(isFilledSet),
    })),
  }
}

export const isWorkoutEdit = (action: TWorkoutDiaryAction): action is TWorkoutEdit =>
  action.type === 'rename' ||
  action.type === 'edit-note' ||
  action.type === 'append-note' ||
  action.type === 'edit-set' ||
  action.type === 'edit-set-values'

const updateExercise = (
  workout: TActiveWorkout,
  catalogId: string,
  update: (exercise: TWorkoutExercise) => TWorkoutExercise,
): TActiveWorkout => ({
  ...workout,
  exercises: workout.exercises.map((exercise) => (exercise.catalogId === catalogId ? update(exercise) : exercise)),
})

const changeWorkoutSets = (workout: TActiveWorkout, action: TSetChange) => {
  const { catalogId } = action
  const exercise = workout.exercises.find((entry) => entry.catalogId === catalogId)
  if (!exercise) return { workout, writeIssue: 'Упражнение уже удалено.' }

  const { sets } = exercise
  if (action.type === 'add-set') {
    if (sets.length >= maxSetCount) return { workout, writeIssue: `Максимум ${maxSetCount} подходов.` }
    return {
      workout: updateExercise(workout, catalogId, (entry) => ({ ...entry, sets: [...sets, createWorkoutSet()] })),
    }
  }

  const set = sets.find(({ id }) => id === action.setId)
  if (!set) return { workout }
  if (!action.confirmed && needsSetRemovalConfirmation(set)) {
    return { workout, writeIssue: 'Подтвердите удаление заполненного подхода.' }
  }

  const { rest } = workout
  const updatedRest = rest.current?.setId === action.setId ? { ...rest, current: null } : rest
  const updatedSets = sets.filter(({ id }) => id !== action.setId)
  return {
    workout: updateExercise({ ...workout, rest: updatedRest }, catalogId, (entry) => ({ ...entry, sets: updatedSets })),
  }
}

const changeSetCompletion = (workout: TActiveWorkout, { catalogId, setId, completed }: TSetCompletion) => {
  const set = workout.exercises
    .find((exercise) => exercise.catalogId === catalogId)
    ?.sets.find(({ id }) => id === setId)
  if (!set) throw new Error('Подход не найден')
  if (set.completed === completed) return workout
  if (completed && !canCompleteSet(set)) throw new Error('Укажите корректные вес и повторы')

  const { rest } = workout
  const current = completed
    ? { setId, endsAt: Date.now() + rest.durationSeconds * 1000 }
    : rest.current?.setId === setId
      ? null
      : rest.current
  const updated = updateExercise(workout, catalogId, (exercise) => ({
    ...exercise,
    sets: exercise.sets.map((entry) => (entry.id === setId ? { ...entry, completed } : entry)),
  }))
  return { ...updated, rest: { ...rest, current } }
}

const changeRestDuration = (workout: TActiveWorkout, durationSeconds: number): TActiveWorkout => {
  if (!Number.isSafeInteger(durationSeconds) || durationSeconds < 1) {
    throw new Error('Введите целое положительное число секунд')
  }
  return { ...workout, rest: { ...workout.rest, durationSeconds } }
}

const appendNoteText = (note: string, text: string) => {
  if (!note.trim()) return text
  return note.endsWith('\n') ? note + text : `${note}\n${text}`
}

export const applyWorkoutEdit = (workout: TActiveWorkout, edit: TWorkoutEdit): TActiveWorkout => {
  if (workout.id !== edit.workoutId) return workout
  if (edit.type === 'rename') return { ...workout, name: edit.name }
  if (edit.type === 'edit-note') {
    return updateExercise(workout, edit.catalogId, (exercise) => ({ ...exercise, note: edit.note }))
  }
  if (edit.type === 'append-note') {
    const text = edit.text.trim()
    if (!text) return workout
    return updateExercise(workout, edit.catalogId, (exercise) => ({
      ...exercise,
      note: appendNoteText(exercise.note, text),
    }))
  }
  const valid =
    edit.type === 'edit-set'
      ? isValidNewSetValue(edit.field, edit.value)
      : isValidNewSetValue('weightKg', edit.values.weightKg) && isValidNewSetValue('reps', edit.values.reps)
  if (!valid) return workout
  const values = edit.type === 'edit-set' ? { [edit.field]: edit.value } : edit.values

  return updateExercise(workout, edit.catalogId, (exercise) => ({
    ...exercise,
    sets: exercise.sets.map((set) => (set.id === edit.setId && !set.completed ? { ...set, ...values } : set)),
  }))
}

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

export const withDatabase = async <T>(run: (database: Awaited<ReturnType<typeof openDiaryDatabase>>) => Promise<T>) => {
  const database = await openDiaryDatabase()
  try {
    return await run(database)
  } finally {
    database.close()
  }
}

export const readExercisePhoto = (catalogId: string) =>
  withDatabase((database) => database.read(['photos'], ({ photos }) => photos.get(catalogId)))

export const writeExercisePhoto = (catalogId: string, image: Blob | null) =>
  withDatabase((database) =>
    database.transaction(['catalog', 'photos'], async ({ catalog, photos }) => {
      if (!(await catalog.get(catalogId))) throw new Error('Упражнение не найдено в каталоге')

      await (image ? photos.put({ catalogId, image }) : photos.remove(catalogId))
    }),
  )

export const readWorkoutDiary = () =>
  withDatabase((database) =>
    database.read(stores, async ({ activeWorkout, catalog }) => {
      const [workout, exercises] = await Promise.all([activeWorkout.get(), catalog.list()])
      return { workout, catalog: exercises }
    }),
  )

export const readWorkoutHistory = () =>
  withDatabase((database) =>
    database.read(['history'], async ({ history }) => {
      const workouts = await history.list()
      return workouts.toSorted(newestFirst)
    }),
  )

export const readCompletedWorkout = (workoutId: string) =>
  withDatabase((database) => database.read(['history'], ({ history }) => history.get(workoutId)))

const deleteHistoryWorkout = (historyId: string) =>
  withDatabase((database) =>
    database.transaction([...stores, 'history'], async ({ activeWorkout, catalog, history }) => {
      await history.remove(historyId)
      const [workout, exercises] = await Promise.all([activeWorkout.get(), catalog.list()])
      return { workout, catalog: exercises }
    }),
  )

const finishWorkout = ({ workoutId, confirmedSetIds }: TFinishWorkout) =>
  withDatabase((database) =>
    database.transaction([...stores, 'history'], async ({ activeWorkout, catalog, history }) => {
      const [workout, exercises] = await Promise.all([activeWorkout.get(), catalog.list()])
      if (workout?.id !== workoutId) {
        return { workout, catalog: exercises, writeIssue: 'Активная тренировка изменилась' }
      }

      const { issue, incompleteSetIds } = getWorkoutCompletion(workout)
      const confirmed = new Set(confirmedSetIds)
      const completionIssue =
        issue ??
        (incompleteSetIds.some((id) => !confirmed.has(id)) ? 'Требуется подтверждение невыполненных подходов.' : null)
      if (completionIssue) return { workout, catalog: exercises, writeIssue: completionIssue }

      await history.put(snapshotWorkout(workout, exercises))
      await activeWorkout.remove(workout.id)
      return { workout: undefined, catalog: exercises }
    }),
  )

const copyWorkout = ({ name, exercises }: TCompletedWorkout) =>
  createActiveWorkout(
    name,
    exercises.map(({ catalogId, sets }) => ({
      catalogId,
      note: '',
      sets: sets.map((set) => copySetValues(set)),
    })),
  )

const repeatWorkout = (historyId: string) =>
  withDatabase((database) =>
    database.transaction([...stores, 'history'], async ({ activeWorkout, catalog, history }) => {
      const [current, catalogExercises] = await Promise.all([activeWorkout.get(), catalog.list()])
      if (current) {
        return { workout: current, catalog: catalogExercises, writeIssue: 'Уже есть активная тренировка.' }
      }

      const source = await history.get(historyId)
      if (!source) {
        return { workout: undefined, catalog: catalogExercises, writeIssue: 'Запись тренировки не найдена.' }
      }

      const { workout } = await activeWorkout.create(copyWorkout(source))
      return { workout, catalog: catalogExercises }
    }),
  )

const setCatalogVisibility = ({ catalogId, hidden }: { catalogId: string; hidden: boolean }) =>
  withDatabase((database) =>
    database.transaction(stores, async ({ activeWorkout, catalog }) => {
      const [workout, exercises] = await Promise.all([activeWorkout.get(), catalog.list()])
      const exercise = exercises.find(({ id }) => id === catalogId)
      if (!exercise || Boolean(exercise.hidden) === hidden) return { workout, catalog: exercises }

      const updated = { ...exercise, hidden }
      await catalog.put(updated)
      return { workout, catalog: exercises.map((entry) => (entry.id === catalogId ? updated : entry)) }
    }),
  )

const addExercise = ({ workoutId, exercise: selection }: { workoutId: string; exercise: TExerciseSelection }) =>
  withDatabase((database) =>
    database.transaction([...stores, 'history'], async ({ activeWorkout, catalog, history }) => {
      const [workout, exercises] = await Promise.all([activeWorkout.get(), catalog.list()])
      if (workout?.id !== workoutId) throw new Error('Активная тренировка изменилась')

      const { exercise, created } = findOrCreateExercise(selection, exercises)
      if (exercise.hidden) return { workout, catalog: exercises, writeIssue: 'Сначала верните упражнение в каталог.' }
      if (workout.exercises.some(({ catalogId }) => catalogId === exercise.id)) return { workout, catalog: exercises }

      const entry = startExercise(exercise.id, created ? [] : await history.list())
      const updated = { ...workout, exercises: [...workout.exercises, entry] }
      if (created) await catalog.put(exercise)
      await activeWorkout.save(updated)
      return { workout: updated, catalog: created ? [...exercises, exercise] : exercises }
    }),
  )

export const writeWorkoutDiary = (action: TWorkoutDiaryAction): Promise<TWorkoutDiaryWrite> => {
  if (action.type === 'finish-workout') return finishWorkout(action)
  if (action.type === 'repeat-workout') return repeatWorkout(action.historyId)
  if (action.type === 'delete-history-workout') return deleteHistoryWorkout(action.historyId)
  if (action.type === 'set-catalog-visibility') return setCatalogVisibility(action)
  if (action.type === 'add-exercise') return addExercise(action)

  return withDatabase((database) =>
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

      if (isWorkoutEdit(action)) {
        const updated = applyWorkoutEdit(workout, action)
        await activeWorkout.save(updated)
        return { workout: updated, catalog: exercises }
      }

      if (action.type === 'complete-set' || action.type === 'set-rest-duration') {
        const updated =
          action.type === 'complete-set'
            ? changeSetCompletion(workout, action)
            : changeRestDuration(workout, action.durationSeconds)
        await activeWorkout.save(updated)
        return { workout: updated, catalog: exercises }
      }

      if (action.type === 'add-set' || action.type === 'remove-set') {
        const result = changeWorkoutSets(workout, action)
        if (result.workout !== workout) await activeWorkout.save(result.workout)
        return { ...result, catalog: exercises }
      }

      const updated = removeExercise(workout, action.catalogId)
      await activeWorkout.save(updated)
      return { workout: updated, catalog: exercises }
    }),
  )
}
