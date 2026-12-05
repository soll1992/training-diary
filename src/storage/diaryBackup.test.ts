// @vitest-environment node

import 'fake-indexeddb/auto'

import { deleteDB } from 'idb'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { exportDiaryBackup, parseDiaryBackup, replaceDiaryWithBackup } from './diaryBackup'

const exercise = {
  catalogId: 'press',
  note: 'Сиденье на 3',
  sets: [
    { id: 'set-1', weightKg: 42.5, reps: 10, completed: true },
    { id: 'set-2', weightKg: null, reps: null, completed: false },
  ],
}
const backup = {
  schemaVersion: 1,
  catalog: [{ id: 'press', name: 'Жим ногами' }],
  photos: [{ catalogId: 'press', mimeType: 'image/jpeg', base64: '/9j/2Q==' }],
  activeWorkout: {
    id: 'active',
    name: 'Ноги',
    startedAt: 2000,
    exercises: [exercise],
    rest: { durationSeconds: 120, current: { endsAt: 122_000, setId: 'set-1' } },
  },
  history: [
    {
      id: 'previous',
      name: 'Прошлая тренировка',
      startedAt: 1,
      completedAt: 1000,
      exercises: [
        { ...exercise, note: 'Прошлая заметка', name: 'Жим ногами', sets: [{ ...exercise.sets[0], id: 'past-set' }] },
      ],
    },
  ],
}
const emptyBackup = { schemaVersion: 1, catalog: [], photos: [], activeWorkout: null, history: [] }

describe('Резервная копия дневника', () => {
  afterEach(async () => {
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
    await deleteDB('training-diary')
  })

  it('восстанавливает все данные, включая фото, историю и таймер, из экспортированного JSON', async () => {
    // Проверку декодером JPEG выполняет браузер. Здесь проверяем сохранность байтов.
    const decode = vi.fn<() => Promise<void>>().mockResolvedValue(undefined)
    vi.stubGlobal(
      'Image',
      class {
        decode = decode
      },
    )
    const original = await parseDiaryBackup(JSON.stringify(backup))
    await replaceDiaryWithBackup(original)
    const exported = await exportDiaryBackup()
    expect(JSON.parse(exported)).toStrictEqual({ ...backup, schemaVersion: 2 })

    await replaceDiaryWithBackup(await parseDiaryBackup(JSON.stringify(emptyBackup)))
    expect(JSON.parse(await exportDiaryBackup())).toStrictEqual({ ...emptyBackup, schemaVersion: 2 })
    await replaceDiaryWithBackup(await parseDiaryBackup(exported))
    await expect(exportDiaryBackup()).resolves.toBe(exported)
    expect(decode).toHaveBeenCalledTimes(2)
  })

  it('восстанавливает из v2 упражнения без подходов в активной тренировке и истории', async () => {
    const emptyExercise = { ...exercise, sets: [] }
    const hidden = { id: 'curl', name: 'Сгибание ног', hidden: true }
    const versionTwo = {
      ...backup,
      schemaVersion: 2,
      catalog: [hidden, ...backup.catalog],
      photos: [],
      activeWorkout: {
        ...backup.activeWorkout,
        exercises: [emptyExercise],
        rest: { durationSeconds: 120, current: null },
      },
      history: backup.history.map((workout) => ({
        ...workout,
        exercises: [...workout.exercises, { catalogId: hidden.id, name: hidden.name, note: 'Заметка', sets: [] }],
      })),
    }
    await replaceDiaryWithBackup(await parseDiaryBackup(JSON.stringify(versionTwo)))
    expect(JSON.parse(await exportDiaryBackup())).toStrictEqual(versionTwo)
    await expect(parseDiaryBackup(JSON.stringify({ ...versionTwo, schemaVersion: 1 }))).rejects.toThrow(
      'некорректные данные',
    )
  })

  it('откатывает замену всех хранилищ при ошибке записи истории', async () => {
    const original = await parseDiaryBackup(JSON.stringify({ ...backup, photos: [] }))
    original.photos.push({ catalogId: 'press', image: new Blob(['исходное фото'], { type: 'image/jpeg' }) })
    await replaceDiaryWithBackup(original)
    const saved = await exportDiaryBackup()
    vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementationOnce(() => {
      throw new DOMException('Сбой записи', 'QuotaExceededError')
    })

    const updated = { ...original, catalog: [], photos: [], activeWorkout: null }
    await expect(replaceDiaryWithBackup(updated)).rejects.toThrow('Сбой записи')
    await expect(exportDiaryBackup()).resolves.toBe(saved)
  })

  it('использует подготовленное фото только в экспортируемой копии', async () => {
    const original = await parseDiaryBackup(JSON.stringify({ ...backup, photos: [] }))
    original.photos.push({ catalogId: 'press', image: new Blob(['original'], { type: 'image/jpeg' }) })
    await replaceDiaryWithBackup(original)
    const before = await exportDiaryBackup()

    const exported = await exportDiaryBackup(() => Promise.resolve(new Blob(['small'], { type: 'image/jpeg' })))
    expect(JSON.parse(exported)).toStrictEqual({
      ...backup,
      schemaVersion: 2,
      photos: [{ catalogId: 'press', mimeType: 'image/jpeg', base64: btoa('small') }],
    })
    await expect(exportDiaryBackup()).resolves.toBe(before)
  })

  it.each([
    { change: { schemaVersion: 3 }, error: 'Поддерживаются версии 1 и 2' },
    {
      change: { schemaVersion: 2, catalog: [{ ...backup.catalog[0], hidden: 'true' }] },
      error: 'некорректные данные',
    },
    { change: { catalog: [...backup.catalog, ...backup.catalog] }, error: 'повторяющиеся идентификаторы' },
    { change: { catalog: [] }, error: 'неизвестные ссылки' },
    { change: { photos: [{ ...backup.photos[0], base64: btoa('not JPEG') }] }, error: 'повреждённое фото' },
  ])('отклоняет копию с ошибкой «$error»', async ({ change, error }) => {
    await expect(parseDiaryBackup(JSON.stringify({ ...backup, ...change }))).rejects.toThrow(error)
  })
})
