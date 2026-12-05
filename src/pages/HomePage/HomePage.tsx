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

  const nextTheme = theme === 'dark' ? 'light' : 'dark'
  const themeAction = nextTheme === 'light' ? 'Включить светлую тему' : 'Включить тёмную тему'

  const toggleTheme = () => {
    document.documentElement.dataset.theme = nextTheme
    document.querySelector('meta[name="color-scheme"]')?.setAttribute('content', nextTheme)
    document
      .querySelector('meta[name="theme-color"]')
      ?.setAttribute('content', nextTheme === 'light' ? '#075647' : '#111827')
    setTheme(nextTheme)

    try {
      localStorage.setItem('training-diary:theme:v1', nextTheme)
    } catch {
      // Тема уже применена и доступна до закрытия страницы.
    }
  }

  return (
    <>
      <div className={styles.heading}>
        <h1 id="page-title">Дневник тренировок</h1>
        <button
          className={styles.themeButton}
          type="button"
          aria-label={themeAction}
          title={themeAction}
          onClick={toggleTheme}
        >
          <svg
            width="22"
            height="22"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.75"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            {nextTheme === 'light' ? (
              <>
                <circle cx="12" cy="12" r="4" />
                <path d="M12 2v2m0 16v2M2 12h2m16 0h2M4.93 4.93l1.42 1.42m11.3 11.3 1.42 1.42m0-14.14-1.42 1.42m-11.3 11.3-1.42 1.42" />
              </>
            ) : (
              <path d="M20.9 13.35A9 9 0 0 1 10.65 3.1a9 9 0 1 0 10.25 10.25Z" />
            )}
          </svg>
        </button>
      </div>
      <WorkoutEntry diary={diary} />
    </>
  )
}
