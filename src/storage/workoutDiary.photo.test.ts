// @vitest-environment node

import 'fake-indexeddb/auto'

import { deleteDB } from 'idb'
import assert from 'node:assert/strict'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { readExercisePhoto, writeExercisePhoto, writeWorkoutDiary } from './workoutDiary'

const addExercise = async () => {
  const { workout } = await writeWorkoutDiary({ type: 'create' })
  assert(workout)
  const { catalog } = await writeWorkoutDiary({
    type: 'add-exercise',
    workoutId: workout.id,
    exercise: { name: 'Жим ногами' },
  })
  const [exercise] = catalog
  assert(exercise)
  return { catalogId: exercise.id, workoutId: workout.id }
}

const jpeg = (content: string) => new Blob([content], { type: 'image/jpeg' })

describe('Фотография упражнения', () => {
  afterEach(async () => {
    vi.restoreAllMocks()
    await deleteDB('training-diary')
  })

  it('хранит актуальный снимок в каталоге и удаляет его по запросу', async () => {
    const { catalogId, workoutId } = await addExercise()
    await writeExercisePhoto(catalogId, jpeg('первое фото'))
    await writeExercisePhoto(catalogId, jpeg('новое фото'))
    await writeWorkoutDiary({ type: 'remove-workout', workoutId })

    const restored = await readExercisePhoto(catalogId)
    expect(restored?.image.type).toBe('image/jpeg')
    await expect(restored?.image.text()).resolves.toBe('новое фото')

    await writeExercisePhoto(catalogId, null)
    await expect(readExercisePhoto(catalogId)).resolves.toBeUndefined()
  })

  it('сохраняет прежний снимок после прерывания транзакции замены', async () => {
    const { catalogId } = await addExercise()
    await writeExercisePhoto(catalogId, jpeg('прежнее фото'))

    vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementationOnce(function abortWrite(this: IDBObjectStore) {
      this.transaction.abort()
      throw new DOMException('Сбой записи фото', 'AbortError')
    })

    await expect(writeExercisePhoto(catalogId, jpeg('новое фото'))).rejects.toThrow('Сбой записи фото')
    const restored = await readExercisePhoto(catalogId)
    await expect(restored?.image.text()).resolves.toBe('прежнее фото')
  })
})
