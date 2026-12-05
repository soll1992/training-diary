import { useEffect, useRef } from 'react'
import { matchPath, Navigate, NavLink, Route, Routes, useLocation } from 'react-router'

import { BackupPage } from '@/pages/BackupPage'
import { HistoryPage } from '@/pages/HistoryPage'
import { HomePage } from '@/pages/HomePage'
import { WorkoutPage } from '@/pages/WorkoutPage'

import styles from './App.module.scss'
import { useWorkoutDiary } from './hooks/useWorkoutDiary'

const appTitle = 'Дневник тренировок'
const routes = [
  { path: '/', label: 'Главная' },
  { path: '/workout', label: 'Тренировка' },
  { path: '/history', label: 'История' },
  { path: '/backup', label: 'Резервная копия' },
]

export const App = () => {
  const { pathname } = useLocation()
  const diary = useWorkoutDiary()
  const previousPath = useRef(pathname)
  const mainRef = useRef<HTMLElement>(null)

  useEffect(() => {
    const route = routes.find(({ path }) => matchPath(path === '/history' ? '/history/*' : path, pathname))
    document.title = route && route.path !== '/' ? `${route.label} · ${appTitle}` : appTitle

    if (previousPath.current !== pathname) {
      previousPath.current = pathname
      mainRef.current?.focus()
    }
  }, [pathname])

  return (
    <div className={styles.shell}>
      <header>
        <nav aria-label="Разделы дневника">
          <ul className={styles.navigation}>
            {routes.map(({ path, label }) => (
              <li key={path}>
                <NavLink className={styles.link} to={path} end={path !== '/history'}>
                  {label}
                </NavLink>
              </li>
            ))}
          </ul>
        </nav>
      </header>
      <main className={styles.main} id="main" ref={mainRef} tabIndex={-1} aria-labelledby="page-title">
        <Routes>
          <Route path="/" element={<HomePage diary={diary} />} />
          <Route path="/workout" element={<WorkoutPage diary={diary} />} />
          <Route
            path="/history/:workoutId?"
            element={
              <HistoryPage key={`${diary.backupRevision}:${diary.lastCompletedWorkoutId ?? ''}`} diary={diary} />
            }
          />
          <Route path="/backup" element={<BackupPage diary={diary} />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </main>
    </div>
  )
}
