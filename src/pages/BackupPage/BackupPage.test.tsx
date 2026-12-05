import 'fake-indexeddb/auto'

import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { deleteDB } from 'idb'
import assert from 'node:assert/strict'
import { HashRouter } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { App } from '@/App'
import { readWorkoutDiary, writeWorkoutDiary } from '@/storage/workoutDiary'

const backup = {
  schemaVersion: 1,
  catalog: [{ id: 'press', name: 'Жим ногами' }],
  photos: [],
  activeWorkout: {
    id: 'imported',
    name: 'Восстановленная',
    startedAt: 123,
    exercises: [],
    rest: { durationSeconds: 90, current: null },
  },
  history: [
    {
      id: 'old',
      name: 'Восстановленная история',
      startedAt: 1,
      completedAt: 10,
      exercises: [
        {
          catalogId: 'press',
          name: 'Жим ногами',
          note: 'Сиденье на 3',
          sets: [{ id: 'set-1', weightKg: 42, reps: 10, completed: true }],
        },
      ],
    },
  ],
}

const openBackup = async () => {
  globalThis.history.replaceState(null, '', '/#/backup')
  render(
    <HashRouter>
      <App />
    </HashRouter>,
  )
  const dialog = screen.getByText('Заменить дневник?').closest('dialog')
  assert(dialog instanceof HTMLDialogElement)
  // jsdom не открывает модальные диалоги и не обрабатывает method="dialog".
  Object.assign(dialog, { showModal: () => dialog.setAttribute('open', '') })
  dialog.addEventListener('submit', (event) => {
    event.preventDefault()
    const { submitter } = event
    assert(submitter instanceof HTMLButtonElement)
    dialog.returnValue = submitter.value
    dialog.removeAttribute('open')
    fireEvent(dialog, new Event('close'))
  })
  await waitFor(() => expect(screen.getByRole('button', { name: 'Выбрать JSON-файл' }).ariaDisabled).toBe('false'))
}

const selectBackup = (content: string) => {
  const file = new File([content], 'дневник.json', { type: 'application/json' })
  fireEvent.change(screen.getByLabelText('Файл резервной копии'), { target: { files: [file] } })
}

describe('Экран резервной копии', () => {
  afterEach(async () => {
    cleanup()
    vi.restoreAllMocks()
    globalThis.history.replaceState(null, '', '/')
    await deleteDB('training-diary')
  })

  it('подтверждает замену и показывает импортированную тренировку и историю без перезагрузки', async () => {
    await writeWorkoutDiary({ type: 'create' })
    await openBackup()
    selectBackup(JSON.stringify(backup))
    const dialog = await screen.findByRole('dialog', { name: 'Заменить дневник?' })
    fireEvent.click(within(dialog).getByRole('button', { name: 'Заменить дневник' }))
    await screen.findByText('Дневник восстановлен из резервной копии.')

    fireEvent.click(screen.getByRole('link', { name: 'Главная' }))
    fireEvent.click(screen.getByRole('link', { name: 'Продолжить тренировку' }))
    await expect(screen.findByDisplayValue('Восстановленная')).resolves.toBeInstanceOf(HTMLInputElement)
    fireEvent.click(screen.getByRole('link', { name: 'Главная' }))
    fireEvent.click(await screen.findByRole('link', { name: 'Последняя тренировка' }))
    await screen.findByRole('heading', { level: 1, name: 'Восстановленная история' })
    await screen.findByText('Сиденье на 3')
    expect(screen.getByText('Выполнен')).toBeInstanceOf(HTMLElement)
  })

  it('сохраняет прежний дневник после отмены и отклоняет повреждённый JSON', async () => {
    const before = await writeWorkoutDiary({ type: 'create' })
    await openBackup()
    selectBackup(JSON.stringify(backup))
    const dialog = await screen.findByRole('dialog', { name: 'Заменить дневник?' })
    fireEvent.click(within(dialog).getByRole('button', { name: 'Отмена' }))
    await expect(readWorkoutDiary()).resolves.toStrictEqual(before)

    selectBackup('{')
    await screen.findByText('Файл не содержит корректный JSON.')
    expect(screen.queryByRole('dialog')).toBeNull()
    await expect(readWorkoutDiary()).resolves.toStrictEqual(before)
  })

  it('показывает ошибку записи и оставляет прежнюю тренировку доступной', async () => {
    const { workout } = await writeWorkoutDiary({ type: 'create' })
    assert(workout)
    await writeWorkoutDiary({ type: 'rename', workoutId: workout.id, name: 'Исходная тренировка' })
    await openBackup()
    selectBackup(JSON.stringify(backup))
    const dialog = await screen.findByRole('dialog', { name: 'Заменить дневник?' })
    vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementationOnce(() => {
      throw new DOMException('Сбой записи', 'QuotaExceededError')
    })
    fireEvent.click(within(dialog).getByRole('button', { name: 'Заменить дневник' }))
    await screen.findByText('Не удалось восстановить дневник. Попробуйте импортировать файл снова.')

    fireEvent.click(screen.getByRole('link', { name: 'Тренировка' }))
    await expect(screen.findByDisplayValue('Исходная тренировка')).resolves.toBeInstanceOf(HTMLInputElement)
  })
})
