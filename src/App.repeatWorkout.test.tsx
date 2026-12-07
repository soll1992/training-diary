import 'fake-indexeddb/auto'

import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { deleteDB } from 'idb'
import assert from 'node:assert/strict'
import { Blob } from 'node:buffer'
import { URL } from 'node:url'
import { HashRouter } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'

import type { TCompletedWorkout } from './storage/diaryModel'

import { App } from './App'
import { openDiaryDatabase } from './storage/diaryDatabase'
import { readCompletedWorkout, readWorkoutDiary, writeExercisePhoto, writeWorkoutDiary } from './storage/workoutDiary'

const press = { id: 'press', name: 'Жим ногами' }
const curl = { id: 'curl', name: 'Сгибание ног' }
const startedAt = Date.UTC(2026, 11, 4, 12)

const source: TCompletedWorkout = {
  id: 'legs',
  name: 'Ноги',
  startedAt,
  completedAt: startedAt + 1000,
  exercises: [
    {
      catalogId: press.id,
      name: press.name,
      note: 'Сиденье на 3',
      sets: [
        { id: 'press-1', weightKg: 0, reps: 12, completed: true },
        { id: 'press-2', weightKg: 42.5, reps: 8, completed: false },
        { id: 'press-3', weightKg: null, reps: null, completed: false },
      ],
    },
    {
      catalogId: curl.id,
      name: curl.name,
      note: 'Тяжёлый подход',
      sets: [{ id: 'curl-1', weightKg: 20, reps: null, completed: false }],
    },
  ],
}

const seedHistory = async () => {
  const database = await openDiaryDatabase()
  await database.transaction(['catalog', 'history'], async ({ catalog, history }) => {
    await Promise.all([
      catalog.put(press),
      catalog.put(curl),
      history.put(source),
      history.put({ ...source, id: 'newer', name: 'Ноги на следующей неделе', completedAt: source.completedAt + 1000 }),
    ])
  })
  database.close()
}

const openHistory = () => {
  globalThis.history.replaceState(null, '', `/#/history/${source.id}`)
  render(
    <HashRouter>
      <App />
    </HashRouter>,
  )
}

const repeatButton = () => screen.findByRole('button', { name: 'Повторить тренировку' })
const activeName = () => screen.findByRole<HTMLInputElement>('textbox', { name: 'Название тренировки' })

describe('Повтор тренировки из истории', () => {
  afterEach(async () => {
    cleanup()
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
    globalThis.history.replaceState(null, '', '/')
    await deleteDB('training-diary')
  })

  it('открывает активную копию со всеми подходами и фото даже для скрытого упражнения', async () => {
    await seedHistory()
    vi.stubGlobal('URL', URL)
    vi.stubGlobal('Blob', Blob)
    await writeExercisePhoto(press.id, new globalThis.Blob(['актуальное фото'], { type: 'image/jpeg' }))
    await writeWorkoutDiary({ type: 'set-catalog-visibility', catalogId: press.id, hidden: true })
    openHistory()

    fireEvent.click(await repeatButton())
    const name = await activeName()
    expect(name.value).toBe(source.name)
    const exercise = within(screen.getByRole('listitem', { name: press.name }))
    await exercise.findByRole('img', { name: `Фото упражнения «${press.name}»` })

    const { workout } = await readWorkoutDiary()
    expect(workout).toMatchObject({
      rest: { durationSeconds: 90, current: null },
      exercises: source.exercises.map(({ catalogId, sets }) => ({
        catalogId,
        note: '',
        sets: sets.map(({ weightKg, reps }) => ({ weightKg, reps, completed: false })),
      })),
    })
    expect(workout?.id).not.toBe(source.id)
    const sourceSetIds = new Set(source.exercises.flatMap(({ sets }) => sets.map(({ id }) => id)))
    expect(workout?.exercises.every(({ sets }) => sets.every(({ id }) => !sourceSetIds.has(id)))).toBe(true)
    await expect(readCompletedWorkout(source.id)).resolves.toStrictEqual(source)
  })

  it('позволяет изменить повторы и отметить подход с перенесённым дробным весом', async () => {
    await seedHistory()
    openHistory()
    fireEvent.click(await repeatButton())
    await activeName()
    const exercise = within(await screen.findByRole('listitem', { name: press.name }))

    const row = within(exercise.getByRole('group', { name: 'Подход 2' }))
    const weight = row.getByRole<HTMLInputElement>('textbox', { name: 'Вес, кг' })
    fireEvent.focus(weight)
    fireEvent.blur(weight)
    expect(weight.value).toBe('42,5')
    expect(row.queryByRole('alert')).toBeNull()
    fireEvent.change(row.getByRole('textbox', { name: 'Повторы' }), { target: { value: '9' } })
    await waitFor(() =>
      expect(row.getByRole('button', { name: 'Выполнение подхода 2' }).getAttribute('aria-disabled')).toBe('false'),
    )
    fireEvent.click(row.getByRole('button', { name: 'Выполнение подхода 2' }))
    await screen.findByRole('timer')
    await expect(readWorkoutDiary()).resolves.toMatchObject({
      workout: { exercises: [{ sets: [{}, { weightKg: 42.5, reps: 9, completed: true }, {}] }, {}] },
    })
  })

  it('предлагает продолжить тренировку, созданную после открытия записи', async () => {
    await seedHistory()
    openHistory()
    const repeat = await repeatButton()

    const { workout: existing } = await writeWorkoutDiary({ type: 'create' })
    assert(existing)
    await writeWorkoutDiary({ type: 'rename', workoutId: existing.id, name: 'Текущая тренировка' })

    fireEvent.click(repeat)
    const resume = await screen.findByRole('link', { name: 'Продолжить текущую' })
    expect(screen.queryByRole('button', { name: 'Повторить тренировку' })).toBeNull()
    fireEvent.click(resume)
    const name = await activeName()
    expect(name.value).toBe('Текущая тренировка')
    await expect(readWorkoutDiary()).resolves.toMatchObject({ workout: { id: existing.id, exercises: [] } })
  })

  it('после сбоя записи позволяет повторить создание копии той же тренировки', async () => {
    await seedHistory()
    openHistory()
    const repeat = await repeatButton()
    vi.spyOn(IDBObjectStore.prototype, 'add').mockImplementationOnce(function abortWrite(this: IDBObjectStore) {
      this.transaction.abort()
      throw new DOMException('Сбой создания копии', 'AbortError')
    })

    fireEvent.click(repeat)
    const error = await screen.findByRole('alert')
    expect(error.textContent).toBe('Не удалось создать копию. Попробуйте ещё раз.')
    await expect(readWorkoutDiary()).resolves.toMatchObject({ workout: undefined })

    fireEvent.click(await repeatButton())
    const name = await activeName()
    expect(name.value).toBe(source.name)
    await expect(readCompletedWorkout(source.id)).resolves.toStrictEqual(source)
  })
})
