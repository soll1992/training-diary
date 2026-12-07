import 'fake-indexeddb/auto'

import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { deleteDB } from 'idb'
import assert from 'node:assert/strict'
import { HashRouter } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { App } from './App'
import { readWorkoutDiary, writeWorkoutDiary } from './storage/workoutDiary'

const openApp = (hash = '') => {
  globalThis.history.replaceState(null, '', `/${hash}`)

  render(
    <HashRouter>
      <App />
    </HashRouter>,
  )
}

const startWorkout = async () => {
  fireEvent.click(await screen.findByRole('button', { name: 'Новая тренировка' }))
  return screen.findByRole<HTMLInputElement>('textbox', { name: 'Название тренировки' })
}

const openPicker = () => {
  fireEvent.click(screen.getByRole('button', { name: 'Добавить упражнение' }))
  return screen.getByRole<HTMLInputElement>('searchbox', { name: 'Название упражнения' })
}

const expectSaved = () =>
  waitFor(() =>
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Завершить тренировку' }).disabled).toBe(false),
  )

describe('Активная тренировка', () => {
  afterEach(async () => {
    cleanup()
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
    globalThis.history.replaceState(null, '', '/')
    await deleteDB('training-diary')
  })

  it('автоматически сохраняет название без сообщения в форме', async () => {
    openApp('#/workout')
    const name = await startWorkout()
    fireEvent.change(name, { target: { value: 'Ноги' } })
    const saveMessage = /^(?:Сохранено|Сохраняем…)$/u
    const messageDuringSave = screen.queryByText(saveMessage)
    await expectSaved()
    expect([messageDuringSave, screen.queryByText(saveMessage)]).toStrictEqual([null, null])
    await expect(readWorkoutDiary()).resolves.toMatchObject({ workout: { name: 'Ноги' } })
  })

  it('восстанавливает последнее название и упражнение при повторном входе', async () => {
    openApp()
    fireEvent.click(screen.getByRole('link', { name: 'К тренировке' }))
    const name = await startWorkout()
    fireEvent.change(name, { target: { value: 'Н' } })
    fireEvent.change(name, { target: { value: 'Ноги' } })
    await expectSaved()

    const search = openPicker()
    fireEvent.change(search, { target: { value: '  Жим    ногами  ' } })
    fireEvent.click(screen.getByRole('button', { name: 'Создать «Жим ногами»' }))
    await screen.findByRole('heading', { name: 'Жим ногами' })
    await expectSaved()
    const { workout } = await readWorkoutDiary()
    expect(workout?.exercises[0]?.sets).toMatchObject(
      Array.from({ length: 3 }, () => ({ weightKg: null, reps: null, completed: false })),
    )

    cleanup()
    openApp()
    const scrollTo = vi.fn<(options: ScrollToOptions) => void>()
    vi.stubGlobal('scrollY', 120)
    vi.stubGlobal('scrollTo', scrollTo)
    fireEvent.click(await screen.findByRole('link', { name: 'Продолжить тренировку' }))
    const restored = await screen.findByRole<HTMLInputElement>('textbox', { name: 'Название тренировки' })
    expect(scrollTo).toHaveBeenCalledWith({ top: 0, behavior: 'instant' })
    expect(document.activeElement).toBe(screen.getByRole('main', { name: 'Тренировка' }))
    expect(restored.value).toBe('Ноги')
    expect(screen.getByRole('heading', { name: 'Жим ногами' })).toBeDefined()
  })

  it('ищет по части названия и повторно использует упражнение каталога', async () => {
    openApp('#/workout')
    await startWorkout()
    const search = openPicker()
    fireEvent.change(search, { target: { value: 'Жим ногами' } })
    fireEvent.click(screen.getByRole('button', { name: 'Создать «Жим ногами»' }))
    await screen.findByText('Уже добавлено')

    fireEvent.change(search, { target: { value: 'жим  ногами' } })
    expect(screen.queryByRole('button', { name: /создать/iu })).toBeNull()
    screen.getByText('Уже добавлено')

    fireEvent.click(screen.getByRole('button', { name: 'Удалить «Жим ногами»' }))
    await screen.findByText('Упражнений пока нет.')
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Скрыть поиск' }))
    fireEvent.change(search, { target: { value: 'ногами' } })
    fireEvent.click(screen.getByRole('button', { name: 'Добавить «Жим ногами»' }))
    await screen.findByRole('heading', { name: 'Жим ногами' })
    const matches = within(screen.getByRole('list', { name: 'Совпадения в каталоге' }))
    expect(document.activeElement).toBe(matches.getByRole('listitem'))

    const { workout, catalog } = await readWorkoutDiary()
    expect(catalog).toMatchObject([{ name: 'Жим ногами' }])
    expect(workout?.exercises).toMatchObject([{ catalogId: catalog[0]?.id }])
  })

  it('после удаления упражнения переносит фокус на следующее упражнение', async () => {
    const { workout } = await writeWorkoutDiary({ type: 'create' })
    assert(workout)
    for (const name of ['Жим ногами', 'Сгибание ног']) {
      await writeWorkoutDiary({ type: 'add-exercise', workoutId: workout.id, exercise: { name } })
    }

    openApp('#/workout')
    const remove = await screen.findByRole('button', { name: 'Удалить «Жим ногами»' })
    remove.focus()
    fireEvent.click(remove)

    const next = screen.getByRole('heading', { name: 'Сгибание ног' })
    await waitFor(() => expect(document.activeElement).toBe(next))
    expect(screen.queryByRole('heading', { name: 'Жим ногами' })).toBeNull()
  })

  it('скрывает запись из подбора и после перезапуска возвращает её по точному имени', async () => {
    openApp('#/workout')
    await startWorkout()
    const search = openPicker()
    const name = 'Жим ногами'
    fireEvent.change(search, { target: { value: name } })
    fireEvent.click(screen.getByRole('button', { name: `Создать «${name}»` }))
    await expectSaved()
    const {
      catalog: [original],
    } = await readWorkoutDiary()
    assert(original)

    fireEvent.change(search, { target: { value: 'Жим' } })
    fireEvent.click(screen.getByRole('button', { name: `Скрыть из каталога «${name}»` }))
    await screen.findByText('Совпадений нет.')
    expect(screen.getByRole('heading', { name })).toBeDefined()

    cleanup()
    openApp('#/workout')
    await screen.findByRole('heading', { name })
    const restoredSearch = openPicker()
    expect(screen.queryByRole('button', { name: `Скрыть из каталога «${name}»` })).toBeNull()
    fireEvent.change(restoredSearch, { target: { value: '  жИМ   ногами  ' } })
    expect(screen.queryByRole('button', { name: /создать/iu })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: `Вернуть в каталог «${name}»` }))
    await screen.findByText('Уже добавлено')
    await expect(readWorkoutDiary()).resolves.toMatchObject({
      catalog: [{ ...original, hidden: false }],
      workout: { exercises: [{ catalogId: original.id }] },
    })
  })

  it('сводит одновременное добавление вариантов названия к одной записи', async () => {
    const { workout } = await writeWorkoutDiary({ type: 'create' })
    assert(workout)
    const workoutId = workout.id

    await Promise.all([
      writeWorkoutDiary({ type: 'add-exercise', workoutId, exercise: { name: 'Жим ногами' } }),
      writeWorkoutDiary({ type: 'add-exercise', workoutId, exercise: { name: 'жим  ногами' } }),
    ])

    const { catalog, workout: stored } = await readWorkoutDiary()
    expect(catalog).toHaveLength(1)
    expect(stored?.exercises).toHaveLength(1)
  })

  it('даёт повторить добавление после сбоя записи и сохраняет введённое название', async () => {
    openApp('#/workout')
    await startWorkout()
    const search = openPicker()
    fireEvent.change(search, { target: { value: 'Жим ногами' } })

    vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementationOnce(function abortWrite(this: IDBObjectStore) {
      this.transaction.abort()
      throw new DOMException('Сбой записи тренировки', 'AbortError')
    })
    fireEvent.click(screen.getByRole('button', { name: 'Создать «Жим ногами»' }))

    const error = await screen.findByRole('alert')
    expect(error.textContent).toBe('Не удалось сохранить изменения.')
    expect(search.value).toBe('Жим ногами')
    await expect(readWorkoutDiary()).resolves.toMatchObject({ workout: { exercises: [] }, catalog: [] })

    vi.restoreAllMocks()
    fireEvent.click(screen.getByRole('button', { name: 'Повторить запись' }))
    await screen.findByRole('heading', { name: 'Жим ногами' })
    await expectSaved()
    await expect(readWorkoutDiary()).resolves.toMatchObject({ catalog: [{ name: 'Жим ногами' }] })
  })
})
