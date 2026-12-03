// @vitest-environment node

import 'fake-indexeddb/auto'

import { deleteDB } from 'idb'
import { afterEach, describe, expect, it } from 'vitest'

import type { TActiveWorkout, TCompletedWorkout } from './diaryModel'

import { openDiaryDatabase } from './diaryDatabase'

const catalogExercise = { id: 'leg-press', name: 'Жим ногами' }
const exercise = {
  catalogId: catalogExercise.id,
  note: 'Сиденье на 3',
  sets: [
    { id: 'set-1', weightKg: 0, reps: 10, completed: true },
    { id: 'set-2', weightKg: 42.5, reps: 8, completed: false },
    { id: 'set-3', weightKg: null, reps: null, completed: false },
  ],
}
const workout: TActiveWorkout = {
  id: 'workout-1',
  name: 'Ноги',
  startedAt: 1000,
  exercises: [exercise],
  rest: { durationSeconds: 120, current: { endsAt: 121_000, setId: 'set-1' } },
}
const completedWorkout: TCompletedWorkout = {
  id: 'workout-0',
  name: 'Ноги',
  startedAt: 100,
  completedAt: 900,
  exercises: [{ ...exercise, name: catalogExercise.name }],
}

const connections: Awaited<ReturnType<typeof openDiaryDatabase>>[] = []
const databaseNames = new Set<string>()

const connect = async (name: string) => {
  const db = await openDiaryDatabase(name)

  databaseNames.add(name)
  connections.push(db)

  return db
}

describe('хранилище дневника', () => {
  afterEach(async () => {
    for (const db of connections.splice(0)) {
      db.close()
    }

    await Promise.all([...databaseNames].map((name) => deleteDB(name)))
    databaseNames.clear()
  })

  it('восстанавливает каталог, активную тренировку и историю после открытия базы', async () => {
    const name = crypto.randomUUID()
    const first = await connect(name)

    await first.transaction(['catalog', 'activeWorkout', 'history'], async ({ catalog, activeWorkout, history }) => {
      await catalog.put(catalogExercise)
      await activeWorkout.create(workout)
      await history.put(completedWorkout)
    })
    first.close()

    const reopened = await connect(name)
    const records = await reopened.read(
      ['catalog', 'activeWorkout', 'history'],
      ({ catalog, activeWorkout, history }) => Promise.all([catalog.list(), activeWorkout.get(), history.list()]),
    )

    expect(records).toStrictEqual([[catalogExercise], workout, [completedWorkout]])
  })

  it('возвращает исходный Blob с MIME-типом и байтами после открытия базы', async () => {
    const name = crypto.randomUUID()
    const first = await connect(name)
    const bytes = new Uint8Array([255, 216, 255, 217])

    await first.transaction(['catalog', 'photos'], async ({ catalog, photos }) => {
      await catalog.put(catalogExercise)
      await photos.put({ catalogId: catalogExercise.id, image: new Blob([bytes], { type: 'image/jpeg' }) })
    })
    first.close()

    const reopened = await connect(name)
    const photo = await reopened.read(['photos'], ({ photos }) => photos.get(catalogExercise.id))

    expect(photo?.image).toBeInstanceOf(Blob)
    expect(photo?.image.type).toBe('image/jpeg')
    await expect(photo?.image.arrayBuffer()).resolves.toStrictEqual(bytes.buffer)
  })

  it('откатывает запись истории и удаление активной тренировки при ошибке', async () => {
    const db = await connect(crypto.randomUUID())
    await db.transaction(['activeWorkout'], ({ activeWorkout }) => activeWorkout.create(workout))

    const error = new Error('Прерывание операции')
    const interrupted = db.transaction(['activeWorkout', 'history'], async ({ activeWorkout, history }) => {
      await history.put(completedWorkout)
      await activeWorkout.remove(workout.id)
      throw error
    })

    await expect(interrupted).rejects.toBe(error)
    const records = await db.read(['activeWorkout', 'history'], ({ activeWorkout, history }) =>
      Promise.all([activeWorkout.get(), history.list()]),
    )

    expect(records).toStrictEqual([workout, []])
  })

  it('создаёт одну активную тренировку при параллельных запросах с двух соединений', async () => {
    const name = crypto.randomUUID()
    const first = await connect(name)
    const second = await connect(name)

    const [firstResult, secondResult] = await Promise.all([
      first.transaction(['activeWorkout'], ({ activeWorkout }) => activeWorkout.create()),
      second.transaction(['activeWorkout'], ({ activeWorkout }) => activeWorkout.create()),
    ])
    const stored = await second.read(['activeWorkout'], ({ activeWorkout }) => activeWorkout.get())

    expect([firstResult.status, secondResult.status].toSorted()).toStrictEqual(['created', 'existing'])
    expect(firstResult.workout).toStrictEqual(stored)
    expect(secondResult.workout).toStrictEqual(stored)
    expect(stored?.rest).toStrictEqual({ durationSeconds: 90, current: null })
  })

  it('защищает новую тренировку от сохранения и удаления устаревшей записи', async () => {
    const db = await connect(crypto.randomUUID())

    const old = await db.transaction(['activeWorkout'], ({ activeWorkout }) => activeWorkout.create())
    await db.transaction(['activeWorkout'], ({ activeWorkout }) => activeWorkout.remove(old.workout.id))
    const current = await db.transaction(['activeWorkout'], ({ activeWorkout }) => activeWorkout.create())

    await expect(
      db.transaction(['activeWorkout'], ({ activeWorkout }) => activeWorkout.save(old.workout)),
    ).rejects.toThrow('Активная тренировка изменилась')
    await expect(
      db.transaction(['activeWorkout'], ({ activeWorkout }) => activeWorkout.remove(old.workout.id)),
    ).rejects.toThrow('Активная тренировка изменилась')
    await expect(db.read(['activeWorkout'], ({ activeWorkout }) => activeWorkout.get())).resolves.toStrictEqual(
      current.workout,
    )
  })
})
