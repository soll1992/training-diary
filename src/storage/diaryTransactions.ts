import type { DBSchema, IDBPTransaction } from 'idb'

import type { TActiveWorkout, TCatalogExercise, TCompletedWorkout, TExercisePhoto } from './diaryModel'

export interface IDiarySchema extends DBSchema {
  catalog: { key: string; value: TCatalogExercise }
  photos: { key: string; value: TExercisePhoto }
  activeWorkout: { key: 'active'; value: TActiveWorkout }
  history: { key: string; value: TCompletedWorkout }
}

export type TDiaryStoreName = 'catalog' | 'photos' | 'activeWorkout' | 'history'

type TDiaryTableName = Exclude<TDiaryStoreName, 'activeWorkout'>
type TWriteTransaction = IDBPTransaction<IDiarySchema, readonly TDiaryStoreName[], 'readwrite'>
type TReadTransaction = IDBPTransaction<IDiarySchema, readonly TDiaryStoreName[]> | TWriteTransaction

const activeWorkoutKey = 'active'

const readTable = <TName extends TDiaryTableName>(tx: TReadTransaction, name: TName) => {
  const store = tx.objectStore(name)

  return {
    get: (key: string) => store.get(key),
    list: () => store.getAll(),
  }
}

const writeTable = <TName extends TDiaryTableName>(tx: TWriteTransaction, name: TName) => {
  const store = tx.objectStore(name)

  return {
    ...readTable(tx, name),
    put: (record: IDiarySchema[TName]['value']) => store.put(record),
    remove: (key: string) => store.delete(key),
    clear: () => store.clear(),
  }
}

type TCreateActiveWorkoutResult = {
  status: 'created' | 'existing'
  workout: TActiveWorkout
}

const readActiveWorkout = (tx: TReadTransaction) => {
  const store = tx.objectStore('activeWorkout')

  return { get: () => store.get(activeWorkoutKey) }
}

const writeActiveWorkout = (tx: TWriteTransaction) => {
  const store = tx.objectStore('activeWorkout')
  const { get } = readActiveWorkout(tx)

  const requireActiveWorkout = async (id: string) => {
    const current = await get()

    if (current?.id !== id) {
      throw new Error('Активная тренировка изменилась')
    }
  }

  return {
    get,
    create: async (workout?: TActiveWorkout): Promise<TCreateActiveWorkoutResult> => {
      const existing = await get()
      if (existing) {
        return { status: 'existing', workout: existing }
      }

      const created = workout ?? {
        id: crypto.randomUUID(),
        name: '',
        startedAt: Date.now(),
        exercises: [],
        rest: { durationSeconds: 90, current: null },
      }
      await store.add(created, activeWorkoutKey)

      return { status: 'created', workout: created }
    },
    save: async (workout: TActiveWorkout) => {
      await requireActiveWorkout(workout.id)
      await store.put(workout, activeWorkoutKey)
    },
    remove: async (id: string) => {
      await requireActiveWorkout(id)
      await store.delete(activeWorkoutKey)
    },
  }
}

export const createReadScope = (tx: TReadTransaction) => ({
  get catalog() {
    return readTable(tx, 'catalog')
  },
  get photos() {
    return readTable(tx, 'photos')
  },
  get activeWorkout() {
    return readActiveWorkout(tx)
  },
  get history() {
    return readTable(tx, 'history')
  },
})

export const createWriteScope = (tx: TWriteTransaction) => ({
  get catalog() {
    return writeTable(tx, 'catalog')
  },
  get photos() {
    return writeTable(tx, 'photos')
  },
  get activeWorkout() {
    return writeActiveWorkout(tx)
  },
  get history() {
    return writeTable(tx, 'history')
  },
})
