import 'fake-indexeddb/auto'

import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { deleteDB } from 'idb'
import assert from 'node:assert/strict'
import { Blob } from 'node:buffer'
import { URL } from 'node:url'
import { HashRouter } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'

import type { TActiveWorkout } from './storage/diaryModel'

import { App } from './App'
import { openDiaryDatabase } from './storage/diaryDatabase'
import { readWorkoutDiary, readWorkoutHistory, writeExercisePhoto, writeWorkoutDiary } from './storage/workoutDiary'

const exercise = { id: 'press', name: 'Жим ногами' }
const secondExercise = { id: 'curl', name: 'Сгибание ног' }
const firstNote = 'Сиденье на 3'
const secondNote = 'Последний подход тяжёлый'

const pressSets = [
  { id: 'press-1', weightKg: 0, reps: 10, completed: true },
  { id: 'press-2', weightKg: 40, reps: null, completed: false },
  { id: 'press-3', weightKg: 42.5, reps: 8, completed: true },
]
const press = { catalogId: exercise.id, note: firstNote, sets: pressSets }
const curl = {
  catalogId: secondExercise.id,
  note: secondNote,
  sets: [{ id: 'curl-1', weightKg: null, reps: null, completed: false }],
}

const workout: TActiveWorkout = {
  id: 'legs',
  name: 'Ноги',
  startedAt: Date.UTC(2026, 11, 4, 12),
  rest: { durationSeconds: 90, current: null },
  exercises: [press, curl],
}

const seedWorkout = async (active = workout) => {
  const database = await openDiaryDatabase()
  await database.transaction(['activeWorkout', 'catalog'], async ({ activeWorkout, catalog }) => {
    await Promise.all([activeWorkout.create(active), catalog.put(exercise), catalog.put(secondExercise)])
  })
  database.close()
}

const openApp = (path = '/workout') => {
  globalThis.history.replaceState(null, '', `/#${path}`)
  render(
    <HashRouter>
      <App />
    </HashRouter>,
  )
}

const clickFinish = () => fireEvent.click(screen.getByRole('button', { name: 'Завершить тренировку' }))

const mockDialog = () => {
  const dialog = screen.getByText('Завершить тренировку?').closest('dialog')
  assert(dialog instanceof HTMLDialogElement)
  // jsdom не реализует отправку form method="dialog".
  Object.assign(dialog, {
    showModal: () => dialog.setAttribute('open', ''),
    close: () => dialog.removeAttribute('open'),
  })
  dialog.addEventListener('submit', (event) => {
    event.preventDefault()
    dialog.close()
  })
}

const finishPartial = () => {
  mockDialog()
  clickFinish()
  return within(screen.getByRole('dialog', { name: 'Завершить тренировку?' }))
}

const historyExercise = (name: string) => {
  const entry = screen.getByRole('heading', { name }).closest('li')
  assert(entry)
  return within(entry)
}

const seedDeletableHistory = async () => {
  const [firstSet] = pressSets
  assert(firstSet)
  const records = ['Ранняя тренировка', 'Последняя тренировка'].map((name, index) => ({
    id: `record-${index}`,
    name,
    startedAt: workout.startedAt,
    completedAt: workout.startedAt + index + 1,
    exercises: [{ ...press, name: exercise.name, sets: [{ ...firstSet, weightKg: index === 0 ? 20 : 40 }] }],
  }))
  const database = await openDiaryDatabase()
  await database.transaction(['catalog', 'history'], async ({ catalog, history }) => {
    await Promise.all([catalog.put(exercise), ...records.map((record) => history.put(record))])
  })
  database.close()
}

const mockHistoryDialogs = () => {
  vi.spyOn(document, 'createElement').mockImplementation((name, options) => {
    const element = document.createElementNS('http://www.w3.org/1999/xhtml', name, options)
    assert(element instanceof HTMLElement)
    if (element instanceof HTMLDialogElement) {
      Object.assign(element, {
        showModal: () => element.setAttribute('open', ''),
        close: () => {
          element.removeAttribute('open')
          element.dispatchEvent(new Event('close'))
        },
      })
      element.addEventListener('submit', (event) => {
        event.preventDefault()
        element.close()
      })
    }
    return element
  })
}

const confirmHistoryDeletion = async (name: string) => {
  const button = await screen.findByRole<HTMLButtonElement>('button', { name: `Удалить тренировку «${name}»` })
  await waitFor(() => expect(button.disabled).toBe(false))
  fireEvent.click(button)
  return within(screen.getByRole('dialog', { name: 'Удалить тренировку?' }))
}

const deleteThroughHistory = async (name: string) => {
  const dialog = await confirmHistoryDeletion(name)
  fireEvent.click(dialog.getByRole('button', { name: 'Подтвердить удаление' }))
}

describe('Завершение тренировки и история', () => {
  afterEach(async () => {
    cleanup()
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
    globalThis.history.replaceState(null, '', '/')
    await deleteDB('training-diary')
  })

  it('показывает название и дату, отменяет удаление и позволяет повторить его после сбоя', async () => {
    await seedDeletableHistory()
    mockHistoryDialogs()
    openApp('/history')
    const name = 'Последняя тренировка'
    const confirmation = await confirmHistoryDeletion(name)
    const date = confirmation.getByText(name).nextElementSibling
    expect(date?.getAttribute('datetime')).toBe(new Date(workout.startedAt + 2).toISOString())
    fireEvent.click(confirmation.getByRole('button', { name: 'Отмена' }))
    expect(screen.queryByRole('dialog')).toBeNull()
    await expect(readWorkoutHistory()).resolves.toHaveLength(2)

    vi.spyOn(IDBObjectStore.prototype, 'delete').mockImplementationOnce(function abortWrite(this: IDBObjectStore) {
      this.transaction.abort()
      throw new DOMException('Сбой удаления', 'AbortError')
    })
    await deleteThroughHistory(name)
    const error = await screen.findByRole('alert')
    expect(error.textContent).toBe('Не удалось удалить тренировку.')
    screen.getByRole('link', { name: /^Последняя тренировка/u })
    fireEvent.click(screen.getByRole('button', { name: 'Повторить удаление' }))
    await waitFor(() => expect(screen.queryByRole('link', { name: /^Последняя тренировка/u })).toBeNull())
  })

  it('требует непустое название и выполненный подход', async () => {
    await seedWorkout({ ...workout, name: ' ', exercises: [] })
    openApp()
    const name = await screen.findByRole('textbox', { name: 'Название тренировки' })
    clickFinish()
    expect(screen.getByRole('alert').textContent).toBe('Введите название тренировки')

    fireEvent.change(name, { target: { value: 'Ноги' } })
    await waitFor(() =>
      expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Завершить тренировку' }).disabled).toBe(false),
    )
    clickFinish()
    expect(screen.getByRole('alert').textContent).toBe('Отметьте хотя бы один выполненный подход')
    await expect(readWorkoutHistory()).resolves.toStrictEqual([])
  })

  it('обновляет ссылку на главной, убирает последнюю запись и показывает ошибку по старой ссылке', async () => {
    await seedDeletableHistory()
    mockHistoryDialogs()
    openApp('/history')

    await deleteThroughHistory('Последняя тренировка')
    await waitFor(() => expect(screen.queryByRole('link', { name: /^Последняя тренировка/u })).toBeNull())
    fireEvent.click(screen.getByRole('link', { name: 'Главная' }))
    const latest = await screen.findByRole('link', { name: 'Последняя тренировка' })
    expect(latest.getAttribute('href')).toBe('#/history/record-0')

    fireEvent.click(screen.getByRole('link', { name: 'История' }))
    await deleteThroughHistory('Ранняя тренировка')
    await screen.findByText('Завершённых тренировок пока нет.')
    fireEvent.click(screen.getByRole('link', { name: 'Главная' }))
    await waitFor(() => expect(screen.queryByRole('link', { name: 'Последняя тренировка' })).toBeNull())

    cleanup()
    openApp('/history/record-1')
    await screen.findByText('Запись тренировки не найдена.')
  })

  it('сохраняет активную копию и переносит подходы только из оставшейся истории', async () => {
    await seedDeletableHistory()
    const { workout: copy } = await writeWorkoutDiary({ type: 'repeat-workout', historyId: 'record-1' })
    assert(copy)
    await writeWorkoutDiary({ type: 'delete-history-workout', historyId: 'record-1' })
    await expect(readWorkoutDiary()).resolves.toStrictEqual({ catalog: [exercise], workout: copy })

    await writeWorkoutDiary({ type: 'remove-exercise', workoutId: copy.id, catalogId: exercise.id })
    const { workout: next } = await writeWorkoutDiary({
      type: 'add-exercise',
      workoutId: copy.id,
      exercise: { id: exercise.id },
    })
    expect(next?.exercises[0]?.sets).toMatchObject([{ weightKg: 20, reps: 10, completed: false }])
  })

  it('сохраняет заметки и непустые подходы после подтверждения частичного завершения', async () => {
    await seedWorkout()
    openApp()
    await screen.findByRole('heading', { name: exercise.name })
    const confirmation = finishPartial()
    fireEvent.click(confirmation.getByRole('button', { name: 'Продолжить тренировку' }))
    expect(screen.queryByRole('dialog')).toBeNull()
    await expect(readWorkoutDiary()).resolves.toMatchObject({ workout: { id: workout.id } })

    clickFinish()
    fireEvent.click(screen.getByRole('button', { name: 'Подтвердить завершение' }))
    await screen.findByRole('heading', { level: 1, name: workout.name })
    const pressRecord = historyExercise(exercise.name)
    const curlRecord = historyExercise(secondExercise.name)
    pressRecord.getByText(firstNote)
    curlRecord.getByText(secondNote)
    expect(pressRecord.getAllByRole('listitem').map((item) => item.textContent.replaceAll(/\s/gu, ''))).toStrictEqual([
      'Вес0кгПовторы10Выполнен',
      'Вес40кгПовторы—Невыполнен',
      'Вес42,5кгПовторы8Выполнен',
    ])
    expect({ curlSets: curlRecord.queryAllByRole('listitem'), hash: globalThis.location.hash }).toStrictEqual({
      curlSets: [],
      hash: `#/history/${workout.id}`,
    })

    fireEvent.click(screen.getByRole('link', { name: 'К списку тренировок' }))
    const entry = await screen.findByRole('link', { name: /^Ноги/u })
    fireEvent.click(entry)
    await screen.findByRole('heading', { level: 1, name: workout.name })
    fireEvent.click(screen.getByRole('link', { name: 'Главная' }))
    expect(screen.getByRole('link', { name: 'К тренировке' })).toBeDefined()
    fireEvent.click(await screen.findByRole('link', { name: 'Последняя тренировка' }))
    await screen.findByRole('heading', { level: 1, name: workout.name })
  })

  it('при сбое удаления активной записи откатывает историю и даёт повторить завершение', async () => {
    await seedWorkout({ ...workout, exercises: [{ ...press, sets: pressSets.slice(0, 1) }, curl] })
    openApp()
    await screen.findByRole('heading', { name: exercise.name })

    vi.spyOn(IDBObjectStore.prototype, 'delete').mockImplementationOnce(function abortWrite(this: IDBObjectStore) {
      this.transaction.abort()
      throw new DOMException('Сбой освобождения активной тренировки', 'AbortError')
    })
    clickFinish()
    expect(screen.queryByRole('dialog')).toBeNull()
    const error = await screen.findByRole('alert')
    expect(error.textContent).toBe('Не удалось завершить тренировку.')
    await expect(readWorkoutHistory()).resolves.toStrictEqual([])
    await expect(readWorkoutDiary()).resolves.toMatchObject({ workout: { id: workout.id } })

    fireEvent.click(screen.getByRole('button', { name: 'Повторить запись' }))
    await screen.findByRole('heading', { level: 1, name: workout.name })
    const [history, diary] = await Promise.all([readWorkoutHistory(), readWorkoutDiary()])
    expect({ history, active: diary.workout }).toMatchObject({ history: [{ id: workout.id }], active: undefined })
  })

  it('просит повторное подтверждение, если в другой вкладке сняли отметку', async () => {
    await seedWorkout()
    openApp()
    await screen.findByRole('heading', { name: exercise.name })
    const confirmation = finishPartial()
    await writeWorkoutDiary({
      type: 'complete-set',
      workoutId: workout.id,
      catalogId: exercise.id,
      setId: 'press-1',
      completed: false,
    })
    fireEvent.click(confirmation.getByRole('button', { name: 'Подтвердить завершение' }))
    const error = await screen.findByRole('alert')
    expect(error.textContent).toBe('Требуется подтверждение невыполненных подходов.')
    await expect(readWorkoutHistory()).resolves.toStrictEqual([])

    clickFinish()
    fireEvent.click(screen.getByRole('button', { name: 'Подтвердить завершение' }))
    await screen.findByRole('heading', { level: 1, name: workout.name })
  })

  it('показывает новые записи сверху, переносит подходы по ID и оставляет актуальное фото', async () => {
    const [done] = pressSets
    assert(done)
    const currentName = 'Жим ногами в тренажёре'
    const { startedAt } = workout
    const database = await openDiaryDatabase()
    await database.transaction(['catalog', 'history'], async ({ catalog, history }) => {
      await Promise.all([
        catalog.put({ ...exercise, name: currentName }),
        catalog.put(secondExercise),
        history.put({
          id: 'old',
          name: 'Прошлая тренировка',
          startedAt,
          completedAt: startedAt + 1,
          exercises: [{ ...press, name: exercise.name, sets: [{ ...done, weightKg: 20 }] }],
        }),
        history.put({
          id: 'press-day',
          name: 'Ноги',
          startedAt,
          completedAt: startedAt + 2,
          exercises: [
            { ...press, name: exercise.name },
            { ...curl, name: secondExercise.name },
          ],
        }),
        history.put({
          id: 'old-z-new',
          name: 'Свежая тренировка',
          startedAt,
          completedAt: startedAt + 3,
          exercises: [{ ...curl, name: secondExercise.name, sets: [{ ...done, id: 'new-curl' }] }],
        }),
      ])
    })
    database.close()
    vi.stubGlobal('URL', URL)
    vi.stubGlobal('Blob', Blob)
    await writeExercisePhoto(exercise.id, new globalThis.Blob(['фото'], { type: 'image/jpeg' }))

    openApp('/history')
    const newest = await screen.findByRole('link', { name: /^Свежая тренировка/u })
    const legs = screen.getByRole('link', { name: /^Ноги/u })
    expect(newest.compareDocumentPosition(legs)).toBe(Node.DOCUMENT_POSITION_FOLLOWING)
    fireEvent.click(legs)
    await screen.findByRole('heading', { name: exercise.name })
    expect(screen.queryByRole('heading', { name: currentName })).toBeNull()

    cleanup()
    openApp('/')
    fireEvent.click(await screen.findByRole('link', { name: 'Последняя тренировка' }))
    await screen.findByRole('heading', { level: 1, name: 'Свежая тренировка' })

    fireEvent.click(screen.getByRole('link', { name: 'Главная' }))
    fireEvent.click(screen.getByRole('link', { name: 'К тренировке' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Новая тренировка' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Добавить упражнение' }))
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'Жим' } })
    fireEvent.click(screen.getByRole('button', { name: `Добавить «${currentName}»` }))
    const card = within(await screen.findByRole('listitem', { name: currentName }))
    await card.findByRole('img', { name: `Фото упражнения «${currentName}»` })
    expect(card.getByRole<HTMLTextAreaElement>('textbox', { name: 'Заметка' }).value).toBe('')
    const { workout: next } = await readWorkoutDiary()
    const sets = next?.exercises[0]?.sets
    expect(sets).toMatchObject([
      { weightKg: 0, reps: 10, completed: false },
      { weightKg: 42.5, reps: 8, completed: false },
    ])
    expect(sets?.every(({ id }) => !['press-1', 'press-3'].includes(id))).toBe(true)
  })
})
