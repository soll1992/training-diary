import 'fake-indexeddb/auto'

import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { deleteDB } from 'idb'
import assert from 'node:assert/strict'
import { HashRouter } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { App } from './App'
import { readWorkoutDiary, writeWorkoutDiary } from './storage/workoutDiary'

const start = Date.UTC(2026, 11, 4, 12)
const exerciseName = 'Жим ногами'

const seedWorkout = async () => {
  const { workout } = await writeWorkoutDiary({ type: 'create' })
  assert(workout)
  const { workout: active } = await writeWorkoutDiary({
    type: 'add-exercise',
    workoutId: workout.id,
    exercise: { name: exerciseName },
  })
  const [exercise] = active?.exercises ?? []
  assert(exercise)
  for (const set of exercise.sets.slice(0, 2)) {
    await writeWorkoutDiary({
      type: 'edit-set-values',
      workoutId: workout.id,
      catalogId: exercise.catalogId,
      setId: set.id,
      values: { weightKg: 0, reps: 10 },
    })
  }
}

const openWorkout = () => {
  globalThis.history.replaceState(null, '', '/#/workout')
  render(
    <HashRouter>
      <App />
    </HashRouter>,
  )
}

const row = (index: number) =>
  within(screen.getByRole('group', { name: new RegExp(`^Подход ${index}(?: · выполнен)?$`, 'u') }))
const complete = (index: number) =>
  fireEvent.click(row(index).getByRole('button', { name: `Выполнение подхода ${index}`, pressed: false }))
const undo = (index: number) =>
  fireEvent.click(row(index).getByRole('button', { name: `Выполнение подхода ${index}`, pressed: true }))
const expectSaved = () => waitFor(() => expect(screen.getByRole('status').textContent).toBe('Сохранено'))
const expectTimer = (time: string) =>
  expect(screen.getByRole('timer', { name: 'Осталось отдыхать' }).textContent).toBe(time)
const expectStopped = () => expect(screen.queryByRole('timer')).toBeNull()
const duration = () => screen.getByRole<HTMLInputElement>('spinbutton', { name: 'Длительность отдыха, сек.' })

describe('Отметка подхода и отдых', () => {
  afterEach(async () => {
    cleanup()
    vi.useRealTimers()
    vi.restoreAllMocks()
    globalThis.history.replaceState(null, '', '/')
    await deleteDB('training-diary')
  })

  it('запускает таймер заново с новой длительностью и отменяет только связанную отметку', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(start)
    await seedWorkout()
    openWorkout()
    await screen.findByRole('listitem', { name: exerciseName })
    expect(duration().valueAsNumber).toBe(90)

    complete(1)
    await expectSaved()
    expectTimer('1:30')
    expect([
      row(1).getByRole<HTMLInputElement>('textbox', { name: 'Вес, кг' }).readOnly,
      row(1).getByRole<HTMLButtonElement>('button', { name: 'Надиктовать подход 1' }).disabled,
    ]).toStrictEqual([true, true])

    fireEvent.change(duration(), { target: { value: '45' } })
    fireEvent.click(screen.getByRole('button', { name: 'Сохранить длительность' }))
    await expectSaved()
    expectTimer('1:30')
    vi.setSystemTime(start + 10_000)
    complete(2)
    await expectSaved()
    expectTimer('0:45')

    undo(1)
    await expectSaved()
    expectTimer('0:45')
    expect([
      row(1).getByRole<HTMLInputElement>('textbox', { name: 'Вес, кг' }).readOnly,
      row(1).getByRole<HTMLButtonElement>('button', { name: 'Надиктовать подход 1' }).disabled,
    ]).toStrictEqual([false, false])

    vi.setSystemTime(start + 25_200)
    cleanup()
    openWorkout()
    await screen.findByRole('timer')
    expectTimer('0:30')
    expect(duration().valueAsNumber).toBe(45)

    undo(2)
    await expectSaved()
    expectStopped()
    screen.getByText('Таймер отдыха не запущен')
    await expect(readWorkoutDiary()).resolves.toMatchObject({
      workout: { rest: { durationSeconds: 45, current: null } },
    })
  })

  it('отклоняет дробную длительность, неверные и пустые повторы', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(start)
    await seedWorkout()
    openWorkout()
    await screen.findByRole('listitem', { name: exerciseName })

    fireEvent.change(duration(), { target: { value: '1.5' } })
    fireEvent.click(screen.getByRole('button', { name: 'Сохранить длительность' }))
    expect(duration().validity.stepMismatch).toBe(true)
    await expect(readWorkoutDiary()).resolves.toMatchObject({ workout: { rest: { durationSeconds: 90 } } })

    const reps = row(1).getByRole('textbox', { name: 'Повторы' })
    fireEvent.change(reps, { target: { value: '2,5' } })
    fireEvent.blur(reps)
    complete(1)
    expect(row(1).getByRole('alert').textContent).toBe('Введите целое положительное число повторов.')
    expectStopped()
    fireEvent.change(reps, { target: { value: '' } })
    await expectSaved()
    complete(1)
    expectStopped()
  })

  it('сохраняет отметку вместе с таймером после повтора записи и восстанавливает завершённый отдых', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(start)
    await seedWorkout()
    openWorkout()
    await screen.findByRole('listitem', { name: exerciseName })

    vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementationOnce(function abortWrite(this: IDBObjectStore) {
      this.transaction.abort()
      throw new DOMException('Сбой записи отметки', 'AbortError')
    })
    complete(1)
    const alert = await screen.findByRole('alert')
    expect(alert.textContent).toBe('Не удалось сохранить изменения.')
    const { workout: beforeRetry } = await readWorkoutDiary()
    const set = beforeRetry?.exercises[0]?.sets[0]
    expect(set?.completed).toBe(false)
    expect(beforeRetry?.rest.current).toBeNull()
    expectStopped()

    fireEvent.click(screen.getByRole('button', { name: 'Повторить запись' }))
    await expectSaved()
    expectTimer('1:30')
    await expect(readWorkoutDiary()).resolves.toMatchObject({
      workout: {
        exercises: [{ sets: [{ completed: true }, { completed: false }, { completed: false }] }],
        rest: { current: { endsAt: start + 90_000, setId: set?.id } },
      },
    })

    vi.setSystemTime(start + 90_000)
    cleanup()
    openWorkout()
    await screen.findByText('Отдых завершён')
    expectStopped()
  })
})
