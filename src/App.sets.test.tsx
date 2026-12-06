import 'fake-indexeddb/auto'

import type { queries } from '@testing-library/react'

import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { deleteDB } from 'idb'
import assert from 'node:assert/strict'
import { HashRouter } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { App } from './App'
import { openDiaryDatabase } from './storage/diaryDatabase'
import { readWorkoutDiary, writeWorkoutDiary } from './storage/workoutDiary'

const firstName = 'Жим ногами'
const secondName = 'Сгибание ног'
type TScope = ReturnType<typeof within<typeof queries>>

const openWorkout = () => {
  globalThis.history.replaceState(null, '', '/#/workout')
  render(
    <HashRouter>
      <App />
    </HashRouter>,
  )
}

const seedWorkout = async (names: string[]) => {
  const { workout } = await writeWorkoutDiary({ type: 'create' })
  assert(workout)
  for (const name of names) {
    await writeWorkoutDiary({ type: 'add-exercise', workoutId: workout.id, exercise: { name } })
  }
  const { workout: active } = await readWorkoutDiary()
  assert(active)
  return active
}

const exercise = async (name = firstName) => within(await screen.findByRole('listitem', { name }))
const setRow = (card: Awaited<ReturnType<typeof exercise>>, index: number) =>
  within(card.getByRole('group', { name: new RegExp(`^Подход ${index}(?: · выполнен)?$`, 'u') }))
const removeButton = (card: TScope, index: number) =>
  setRow(card, index).getByRole('button', { name: `Удалить подход ${index}` })
const removalDialog = () => within(screen.getByRole('dialog', { name: 'Удалить подход?' }))
const input = (scope: TScope, name: string) =>
  scope.getByRole<HTMLInputElement | HTMLTextAreaElement>('textbox', { name })
const change = (scope: TScope, name: string, value: string) =>
  fireEvent.change(input(scope, name), { target: { value } })
const expectSaved = () => waitFor(() => expect(screen.getByRole('status').textContent).toBe('Сохранено'))

class MockSpeechRecognition extends EventTarget {
  static readonly sessions: MockSpeechRecognition[] = []
  lang = ''
  continuous = true
  interimResults = true
  start = vi.fn<() => void>()
  abort = vi.fn<() => void>()

  constructor() {
    super()
    MockSpeechRecognition.sessions.push(this)
  }
}

const mockSpeech = () => {
  MockSpeechRecognition.sessions.splice(0)
  vi.stubGlobal('SpeechRecognition', undefined)
  vi.stubGlobal('webkitSpeechRecognition', MockSpeechRecognition)
}

const currentSpeech = () => {
  const session = MockSpeechRecognition.sessions.at(-1)
  assert(session)
  return session
}

const speak = (transcript: string, session = currentSpeech()) => {
  const event = Object.assign(new Event('result'), {
    resultIndex: 0,
    results: [{ isFinal: true, 0: { transcript } }],
  })
  act(() => {
    session.dispatchEvent(event)
  })
}

const enableDialog = (card: TScope) => {
  const dialog = card.getByRole('dialog', { hidden: true })
  assert(dialog instanceof HTMLDialogElement)
  // jsdom не реализует showModal и отправку form method="dialog".
  Object.assign(dialog, {
    showModal: () => dialog.setAttribute('open', ''),
    close: () => {
      dialog.removeAttribute('open')
      fireEvent(dialog, new Event('close'))
    },
  })
  dialog.addEventListener('submit', (event) => {
    event.preventDefault()
    dialog.close()
  })
}

describe('Редактор подходов и заметок', () => {
  afterEach(async () => {
    cleanup()
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
    vi.useRealTimers()
    globalThis.history.replaceState(null, '', '/')
    await deleteDB('training-diary')
  })

  it('добавляет четвёртый пустой подход в конец и восстанавливает правку и заметки при повторном входе', async () => {
    await seedWorkout([firstName, secondName])
    openWorkout()
    const first = await exercise()
    const second = await exercise(secondName)
    expect(first.getAllByRole('group')).toHaveLength(3)
    const add = first.getByRole('button', { name: 'Добавить подход' })
    fireEvent.click(add)
    await expectSaved()
    expect({ count: first.getAllByRole('group').length, focus: document.activeElement }).toStrictEqual({
      count: 4,
      focus: add,
    })

    change(setRow(first, 2), 'Вес, кг', '42')
    change(first, 'Заметка', 'Сиденье на 3')
    change(second, 'Заметка', 'Последний подход тяжёлый')
    await expectSaved()

    cleanup()
    openWorkout()
    const restored = await exercise()
    expect([1, 2, 3, 4].map((index) => input(setRow(restored, index), 'Вес, кг').value)).toStrictEqual([
      '',
      '42',
      '',
      '',
    ])
    expect([
      input(setRow(restored, 4), 'Повторы').value,
      input(restored, 'Заметка').value,
      input(await exercise(secondName), 'Заметка').value,
    ]).toStrictEqual(['', 'Сиденье на 3', 'Последний подход тяжёлый'])
  })

  it('подтверждает удаление заполненной и выполненной строк, сбрасывая только связанный отдых', async () => {
    const workout = await seedWorkout([firstName])
    const [first] = workout.exercises
    assert(first)
    const sets = [
      { id: 'empty', completed: false, weightKg: null, reps: null },
      { id: 'done-first', completed: true, weightKg: 20, reps: 12 },
      { id: 'zero', completed: false, weightKg: 0, reps: null },
      { id: 'done-last', completed: true, weightKg: 25, reps: 8 },
    ]
    const rest = { ...workout.rest, current: { setId: 'done-last', endsAt: Date.now() + 90_000 } }
    const database = await openDiaryDatabase()
    try {
      await database.transaction(['activeWorkout'], ({ activeWorkout }) =>
        activeWorkout.save({ ...workout, rest, exercises: [{ ...first, sets }] }),
      )
    } finally {
      database.close()
    }

    openWorkout()
    const card = await exercise()
    enableDialog(card)
    const confirm = () => fireEvent.click(removalDialog().getByRole('button', { name: 'Подтвердить удаление' }))
    fireEvent.click(removeButton(card, 3))
    fireEvent.click(removalDialog().getByRole('button', { name: 'Отмена' }))
    expect({ count: card.getAllByRole('group').length, weight: input(setRow(card, 3), 'Вес, кг').value }).toStrictEqual(
      {
        count: 4,
        weight: '0',
      },
    )

    fireEvent.click(removeButton(card, 3))
    confirm()
    await expectSaved()
    expect(document.activeElement).toBe(removeButton(card, 3))
    expect(screen.getByRole('timer')).toBeDefined()

    fireEvent.click(removeButton(card, 3))
    confirm()
    await expectSaved()
    expect({ focus: document.activeElement, timer: screen.queryByRole('timer') }).toStrictEqual({
      focus: removeButton(card, 2),
      timer: null,
    })
    const { workout: stored } = await readWorkoutDiary()
    expect({ sets: stored?.exercises[0]?.sets, rest: stored?.rest.current }).toStrictEqual({
      sets: [sets[0], sets[1]],
      rest: null,
    })
  })

  it('удаляет все пустые строки без подтверждения и возвращает фокус на добавление', async () => {
    await seedWorkout([firstName])
    openWorkout()
    const card = await exercise()
    for (const index of [3, 2, 1]) {
      fireEvent.click(removeButton(card, index))
      await expectSaved()
      expect(card.queryAllByRole('group')).toHaveLength(index - 1)
      expect(screen.queryByRole('dialog')).toBeNull()
    }
    expect(document.activeElement).toBe(card.getByRole('button', { name: 'Добавить подход' }))
    await expect(readWorkoutDiary()).resolves.toMatchObject({ workout: { exercises: [{ sets: [] }] } })
  })

  it('просит подтверждение, если в другой вкладке успели заполнить пустой подход', async () => {
    const workout = await seedWorkout([firstName])
    const [first] = workout.exercises
    assert(first)
    const [set] = first.sets
    assert(set)
    openWorkout()
    const card = await exercise()
    await writeWorkoutDiary({
      type: 'edit-set',
      workoutId: workout.id,
      catalogId: first.catalogId,
      setId: set.id,
      field: 'reps',
      value: 8,
    })

    fireEvent.click(removeButton(card, 1))
    const error = await screen.findByRole('alert')
    expect(error.textContent).toBe('Подтвердите удаление заполненного подхода.')
    expect(input(setRow(card, 1), 'Повторы').value).toBe('8')
    enableDialog(card)
    fireEvent.click(removeButton(card, 1))
    fireEvent.click(removalDialog().getByRole('button', { name: 'Подтвердить удаление' }))
    await expectSaved()
    expect(card.getAllByRole('group')).toHaveLength(2)
  })

  it('принимает нулевой вес и пустые значения, отклоняет дроби, буквы и знаки', async () => {
    await seedWorkout([firstName])
    openWorkout()
    const row = setRow(await exercise(), 1)

    change(row, 'Вес, кг', '0')
    change(row, 'Повторы', '10')
    change(row, 'Повторы', '2,5')
    fireEvent.blur(input(row, 'Повторы'))
    await expectSaved()
    expect(row.getByRole('alert').textContent).toBe('Введите целое положительное число повторов.')
    expect(input(row, 'Вес, кг').value).toBe('0')
    expect(input(row, 'Повторы').value).toBe('10')

    change(row, 'Вес, кг', '+42кг')
    fireEvent.input(input(row, 'Вес, кг'), { target: { value: '42,5' }, inputType: 'insertFromPaste' })
    fireEvent.blur(input(row, 'Вес, кг'))

    change(row, 'Повторы', '')
    await expectSaved()
    await expect(readWorkoutDiary()).resolves.toMatchObject({
      workout: { exercises: [{ sets: [{ weightKg: 0, reps: null }, {}, {}] }] },
    })
  })

  it('сохраняет введённые правки при сбое и записывает их при повторе', async () => {
    await seedWorkout([firstName])
    openWorkout()
    const card = await exercise()
    vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementationOnce(function abortWrite(this: IDBObjectStore) {
      this.transaction.abort()
      throw new DOMException('Сбой записи подхода', 'AbortError')
    })

    change(setRow(card, 1), 'Повторы', '10')
    change(card, 'Заметка', 'Сиденье на 3')
    const error = await screen.findByRole('alert')
    expect(error.textContent).toBe('Не удалось сохранить изменения.')
    expect(input(setRow(card, 1), 'Повторы').value).toBe('10')
    expect(input(card, 'Заметка').value).toBe('Сиденье на 3')

    fireEvent.click(screen.getByRole('button', { name: 'Повторить запись' }))
    await expectSaved()
    await expect(readWorkoutDiary()).resolves.toMatchObject({
      workout: { exercises: [{ note: 'Сиденье на 3', sets: [{ reps: 10 }, {}, {}] }] },
    })
  })

  it('проверяет предварительную правку и сохраняет пару только в выбранном подходе после подтверждения', async () => {
    mockSpeech()
    await seedWorkout([firstName])
    openWorkout()
    const card = await exercise()
    const row = setRow(card, 2)
    const opener = row.getByRole('button', { name: 'Надиктовать подход 2' })
    fireEvent.click(opener)
    const dictation = within(card.getByRole('form', { name: 'Диктовка подхода 2' }))
    speak('сорок на десять')
    expect([input(dictation, 'Вес, кг').value, input(dictation, 'Повторы').value]).toStrictEqual(['40', '10'])
    change(dictation, 'Вес, кг', '42,5')
    fireEvent.click(dictation.getByRole('button', { name: 'Подтвердить' }))
    const weightError = dictation.getByRole('alert').textContent
    change(dictation, 'Вес, кг', '42')
    change(dictation, 'Повторы', '0')
    fireEvent.click(dictation.getByRole('button', { name: 'Подтвердить' }))
    expect([weightError, dictation.getByRole('alert').textContent]).toStrictEqual([
      'Введите целый неотрицательный вес.',
      'Введите целое положительное число повторов.',
    ])
    await expect(readWorkoutDiary()).resolves.toMatchObject({
      workout: {
        exercises: [
          {
            sets: [
              { weightKg: null, reps: null },
              { weightKg: null, reps: null },
              { weightKg: null, reps: null },
            ],
          },
        ],
      },
    })

    change(dictation, 'Повторы', '12')
    fireEvent.click(dictation.getByRole('button', { name: 'Подтвердить' }))
    await expectSaved()
    expect(document.activeElement).toBe(opener)
    await expect(readWorkoutDiary()).resolves.toMatchObject({
      workout: {
        exercises: [
          {
            sets: [
              { weightKg: null, reps: null },
              { weightKg: 42, reps: 12, completed: false },
              { weightKg: null, reps: null },
            ],
          },
        ],
      },
    })
  })

  it('оставляет значения после неоднозначной фразы и отмены предпросмотра, позволяя править вручную', async () => {
    mockSpeech()
    await seedWorkout([firstName])
    openWorkout()
    const card = await exercise()
    const row = setRow(card, 1)
    change(row, 'Вес, кг', '30')
    change(row, 'Повторы', '8')
    await expectSaved()
    const opener = row.getByRole('button', { name: 'Надиктовать подход 1' })
    fireEvent.click(opener)
    const dictation = within(card.getByRole('form', { name: 'Диктовка подхода 1' }))
    speak('40 на 10 или 12')
    expect(dictation.getByRole('alert').textContent).toContain(
      'Распознано «40 на 10 или 12». Не удалось разобрать фразу.',
    )
    expect([input(row, 'Вес, кг').value, input(row, 'Повторы').value]).toStrictEqual(['30', '8'])

    fireEvent.click(dictation.getByRole('button', { name: 'Повторить голосовой ввод' }))
    speak('42, 5 кг на 10 повторений.')
    fireEvent.click(card.getByRole('button', { name: 'Отмена' }))
    expect(document.activeElement).toBe(opener)
    await expect(readWorkoutDiary()).resolves.toMatchObject({
      workout: { exercises: [{ sets: [{ weightKg: 30, reps: 8 }, {}, {}] }] },
    })

    change(row, 'Повторы', '9')
    await expectSaved()
    expect(input(row, 'Повторы').value).toBe('9')
  })

  it('показывает оба подтверждённых значения при сбое и сохраняет их вместе при повторе', async () => {
    mockSpeech()
    await seedWorkout([firstName])
    openWorkout()
    const card = await exercise()
    const row = setRow(card, 1)
    fireEvent.click(row.getByRole('button', { name: 'Надиктовать подход 1' }))
    const dictation = within(card.getByRole('form', { name: 'Диктовка подхода 1' }))
    speak('40 на 10')
    vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementationOnce(function abortWrite(this: IDBObjectStore) {
      this.transaction.abort()
      throw new DOMException('Сбой записи подхода', 'AbortError')
    })

    fireEvent.click(dictation.getByRole('button', { name: 'Подтвердить' }))
    const error = await screen.findByRole('alert')
    expect(error.textContent).toBe('Не удалось сохранить изменения.')
    expect([input(row, 'Вес, кг').value, input(row, 'Повторы').value]).toStrictEqual(['40', '10'])
    await expect(readWorkoutDiary()).resolves.toMatchObject({
      workout: { exercises: [{ sets: [{ weightKg: null, reps: null }, {}, {}] }] },
    })

    fireEvent.click(screen.getByRole('button', { name: 'Повторить запись' }))
    await expectSaved()
    await expect(readWorkoutDiary()).resolves.toMatchObject({
      workout: { exercises: [{ sets: [{ weightKg: 40, reps: 10 }, {}, {}] }] },
    })
  })

  it('останавливает микрофон при смене подхода и отмене и игнорирует запоздалый результат', async () => {
    mockSpeech()
    await seedWorkout([firstName, secondName])
    openWorkout()
    const first = await exercise()
    const second = await exercise(secondName)
    fireEvent.click(setRow(first, 1).getByRole('button', { name: 'Надиктовать подход 1' }))
    const previous = currentSpeech()
    expect([previous.lang, previous.continuous, previous.interimResults]).toStrictEqual(['ru-RU', false, false])
    expect(previous.start).toHaveBeenCalledOnce()

    fireEvent.click(setRow(second, 1).getByRole('button', { name: 'Надиктовать подход 1' }))
    expect(previous.abort).toHaveBeenCalledOnce()
    speak('40 на 10', previous)
    const dictation = within(second.getByRole('form', { name: 'Диктовка подхода 1' }))
    expect(dictation.getByRole('status').textContent).toContain('Слушаю.')
    fireEvent.click(dictation.getByRole('button', { name: 'Отмена' }))
    expect(currentSpeech().abort).toHaveBeenCalledOnce()
  })

  it('сообщает об отказе в доступе к микрофону и позволяет повторить попытку', async () => {
    mockSpeech()
    await seedWorkout([firstName])
    openWorkout()
    const card = await exercise()
    fireEvent.click(setRow(card, 1).getByRole('button', { name: 'Надиктовать подход 1' }))
    act(() => {
      currentSpeech().dispatchEvent(Object.assign(new Event('error'), { error: 'not-allowed' }))
    })
    const dictation = within(card.getByRole('form', { name: 'Диктовка подхода 1' }))
    expect(dictation.getByRole('alert').textContent).toContain('Нет доступа к микрофону.')
    fireEvent.click(dictation.getByRole('button', { name: 'Повторить голосовой ввод' }))
    expect(MockSpeechRecognition.sessions).toHaveLength(2)
    expect(currentSpeech().start).toHaveBeenCalledOnce()
    cleanup()
    expect(currentSpeech().abort).toHaveBeenCalledOnce()
  })

  it('оставляет ручной ввод доступным без поддержки распознавания в браузере', async () => {
    vi.stubGlobal('SpeechRecognition', undefined)
    vi.stubGlobal('webkitSpeechRecognition', undefined)
    await seedWorkout([firstName])
    openWorkout()
    const card = await exercise()
    const row = setRow(card, 1)
    fireEvent.click(row.getByRole('button', { name: 'Надиктовать подход 1' }))
    expect(card.getByRole('alert').textContent).toContain('Браузер не поддерживает голосовой ввод.')
    change(row, 'Вес, кг', '40')
    change(row, 'Повторы', '10')
    await expectSaved()
    await expect(readWorkoutDiary()).resolves.toMatchObject({
      workout: { exercises: [{ sets: [{ weightKg: 40, reps: 10 }, {}, {}] }] },
    })
  })

  it('останавливает зависшее распознавание и предлагает повторить попытку', async () => {
    mockSpeech()
    await seedWorkout([firstName])
    openWorkout()
    const card = await exercise()
    vi.useFakeTimers()
    fireEvent.click(setRow(card, 1).getByRole('button', { name: 'Надиктовать подход 1' }))
    act(() => {
      vi.advanceTimersByTime(20_000)
    })
    expect(currentSpeech().abort).toHaveBeenCalledOnce()
    expect(card.getByRole('alert').textContent).toContain('Микрофон не получил фразу вовремя.')
    expect(card.getByRole('button', { name: 'Повторить голосовой ввод' })).toBeDefined()
  })

  it('добавляет отредактированную диктовку только к актуальной заметке выбранного упражнения', async () => {
    mockSpeech()
    const workout = await seedWorkout([firstName, secondName])
    const [first] = workout.exercises
    assert(first)
    openWorkout()
    const card = await exercise()
    change(card, 'Заметка', 'Сиденье на 3')
    change(await exercise(secondName), 'Заметка', 'Тяжёлый подход')
    await expectSaved()
    const opener = card.getByRole('button', { name: 'Надиктовать заметку' })
    fireEvent.click(opener)
    speak('Следующий раз легче')
    const form = within(card.getByRole('form', { name: 'Диктовка заметки' }))
    expect(input(form, 'Распознанный текст').value).toBe('Следующий раз легче')
    change(form, 'Распознанный текст', 'Следующий раз снизить вес.')
    expect(input(card, 'Заметка').value).toBe('Сиденье на 3')

    await writeWorkoutDiary({
      type: 'edit-note',
      workoutId: workout.id,
      catalogId: first.catalogId,
      note: 'Сиденье на 4',
    })
    fireEvent.click(form.getByRole('button', { name: 'Добавить к заметке' }))
    await expectSaved()
    expect(document.activeElement).toBe(opener)
    await expect(readWorkoutDiary()).resolves.toMatchObject({
      workout: { exercises: [{ note: 'Сиденье на 4\nСледующий раз снизить вес.' }, { note: 'Тяжёлый подход' }] },
    })
  })

  it('переключает микрофон с подхода на заметку и не сохраняет отменённый текст', async () => {
    mockSpeech()
    await seedWorkout([firstName])
    openWorkout()
    const card = await exercise()
    fireEvent.click(setRow(card, 1).getByRole('button', { name: 'Надиктовать подход 1' }))
    const setSession = currentSpeech()
    fireEvent.click(card.getByRole('button', { name: 'Надиктовать заметку' }))
    expect(setSession.abort).toHaveBeenCalledOnce()
    speak('Сиденье на 3')
    const form = within(card.getByRole('form', { name: 'Диктовка заметки' }))
    fireEvent.click(form.getByRole('button', { name: 'Отмена' }))
    expect(input(card, 'Заметка').value).toBe('')
    await expect(readWorkoutDiary()).resolves.toMatchObject({ workout: { exercises: [{ note: '' }] } })
  })

  it('сохраняет обе диктовки заметки, если первая запись ожидала повтора после сбоя', async () => {
    mockSpeech()
    await seedWorkout([firstName])
    openWorkout()
    const card = await exercise()
    const dictate = (text: string) => {
      fireEvent.click(card.getByRole('button', { name: 'Надиктовать заметку' }))
      speak(text)
      const form = within(card.getByRole('form', { name: 'Диктовка заметки' }))
      fireEvent.click(form.getByRole('button', { name: 'Добавить к заметке' }))
    }

    vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementationOnce(function abortWrite(this: IDBObjectStore) {
      this.transaction.abort()
      throw new DOMException('Сбой записи заметки', 'AbortError')
    })
    dictate('Темп медленный')
    const error = await screen.findByRole('alert')
    expect(error.textContent).toBe('Не удалось сохранить изменения.')
    expect(input(card, 'Заметка').value).toBe('Темп медленный')

    dictate('Последний подход легче')
    await expectSaved()
    await expect(readWorkoutDiary()).resolves.toMatchObject({
      workout: { exercises: [{ note: 'Темп медленный\nПоследний подход легче' }] },
    })
  })
})
