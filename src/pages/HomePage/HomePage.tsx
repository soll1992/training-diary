import type { ChangeEvent } from 'react'

import { useState } from 'react'

import type { TWorkoutDiaryController } from '@/hooks/useWorkoutDiary'

import { WorkoutEntry } from '@/components/WorkoutEntry'

import styles from './HomePage.module.scss'

type Props = { diary: TWorkoutDiaryController }
type TTheme = 'dark' | 'light'

export const HomePage = ({ diary }: Props) => {
  const [theme, setTheme] = useState<TTheme>(() =>
    document.documentElement.dataset.theme === 'light' ? 'light' : 'dark',
  )

  const changeTheme = ({ currentTarget }: ChangeEvent<HTMLSelectElement>) => {
    const nextTheme = currentTarget.value === 'light' ? 'light' : 'dark'

    document.documentElement.dataset.theme = nextTheme
    document.querySelector('meta[name="color-scheme"]')?.setAttribute('content', nextTheme)
    document
      .querySelector('meta[name="theme-color"]')
      ?.setAttribute('content', nextTheme === 'light' ? '#075647' : '#101915')
    setTheme(nextTheme)

    try {
      localStorage.setItem('training-diary:theme:v1', nextTheme)
    } catch {
      // Тема уже применена и доступна до закрытия страницы.
    }
  }

  return (
    <>
      <h1 id="page-title">Дневник тренировок</h1>
      <WorkoutEntry diary={diary} />
      <label className={styles.theme}>
        Тема
        <select value={theme} onChange={changeTheme}>
          <option value="dark">Тёмная</option>
          <option value="light">Светлая</option>
        </select>
      </label>
    </>
  )
}
