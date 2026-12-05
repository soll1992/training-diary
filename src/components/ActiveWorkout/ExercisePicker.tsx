import { useCallback, useLayoutEffect, useRef, useState } from 'react'

import type { TCatalogExercise, TWorkoutExercise } from '@/storage/diaryModel'

import { compactExerciseName, normalizeExerciseName } from '@/storage/workoutDiary'

import styles from './ActiveWorkout.module.scss'

type Props = {
  open: boolean
  blocked: boolean
  catalog: TCatalogExercise[]
  exercises: TWorkoutExercise[]
  onAdd: (exercise: { id: string } | { name: string }) => void
}

export const ExercisePicker = ({ open, blocked, catalog, exercises, onAdd }: Props) => {
  const [query, setQuery] = useState('')
  const search = useRef<HTMLInputElement>(null)
  const additionFocus = useRef<{ target: HTMLElement | null; exerciseCount: number }>(null)
  const normalized = normalizeExerciseName(query)
  const matches = catalog
    .filter(({ name }) => normalizeExerciseName(name).includes(normalized))
    .toSorted((left, right) => left.name.localeCompare(right.name, 'ru'))
  const existing = new Set(exercises.map(({ catalogId }) => catalogId))
  const canCreate = Boolean(normalized) && !matches.some(({ name }) => normalizeExerciseName(name) === normalized)

  const attachSearch = useCallback((input: HTMLInputElement | null) => {
    search.current = input
    input?.focus()
  }, [])

  useLayoutEffect(() => {
    const pending = additionFocus.current
    if (!pending || exercises.length <= pending.exerciseCount) return

    additionFocus.current = null
    const { target } = pending
    if (!target || document.activeElement !== target) return

    const { top, bottom } = target.getBoundingClientRect()
    if (top < 0 || bottom > window.innerHeight) target.scrollIntoView({ block: 'nearest', behavior: 'instant' })
  }, [exercises.length])

  const add = (exercise: { id: string } | { name: string }, target: HTMLElement | null) => {
    if (blocked) return

    additionFocus.current = { target, exerciseCount: exercises.length }
    target?.focus({ preventScroll: true })
    onAdd(exercise)
  }

  return (
    <div id="exercise-picker" className={styles.picker} hidden={!open}>
      {open ? (
        <search aria-label="Каталог упражнений">
          <form
            className={styles.field}
            onSubmit={(event) => {
              event.preventDefault()
              if (canCreate) add({ name: query }, search.current)
            }}
          >
            <label htmlFor="exercise-name">Название упражнения</label>
            <input
              id="exercise-name"
              name="exerciseName"
              type="search"
              placeholder="Например, Жим ногами"
              autoComplete="off"
              readOnly={blocked}
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              ref={attachSearch}
            />
            {canCreate ? (
              <button type="submit" disabled={blocked} className={styles.create}>
                Создать «{compactExerciseName(query)}»
              </button>
            ) : null}
          </form>
          {matches.length > 0 ? (
            <ul className={styles.catalog} aria-label="Совпадения в каталоге">
              {matches.map(({ id, name }) => (
                <li className={styles.catalogItem} key={id} tabIndex={-1}>
                  <span className={styles.exerciseName}>{name}</span>
                  {existing.has(id) ? (
                    <span className={styles.muted}>Уже добавлено</span>
                  ) : (
                    <button
                      type="button"
                      aria-label={`Добавить «${name}»`}
                      disabled={blocked}
                      onClick={(event) => add({ id }, event.currentTarget.closest('li'))}
                    >
                      Добавить
                    </button>
                  )}
                </li>
              ))}
            </ul>
          ) : (
            <p className={styles.muted}>{normalized ? 'Совпадений нет.' : 'Каталог пока пуст.'}</p>
          )}
        </search>
      ) : null}
    </div>
  )
}
