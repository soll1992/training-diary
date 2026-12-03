import { useEffect, useRef } from 'react'
import { matchPath, Navigate, NavLink, Route, Routes, useLocation } from 'react-router'

import { BackupPage } from '@/pages/BackupPage'
import { HistoryPage } from '@/pages/HistoryPage'
import { HomePage } from '@/pages/HomePage'
import { WorkoutPage } from '@/pages/WorkoutPage'

import styles from './App.module.scss'

const appTitle = 'Дневник тренировок'
const routes = [
  { path: '/', label: 'Главная', Page: HomePage },
  { path: '/workout', label: 'Тренировка', Page: WorkoutPage },
  { path: '/history', label: 'История', Page: HistoryPage },
  { path: '/backup', label: 'Резервная копия', Page: BackupPage },
]

export const App = () => {
  const { pathname } = useLocation()
  const previousPath = useRef(pathname)
  const mainRef = useRef<HTMLElement>(null)

  useEffect(() => {
    const route = routes.find(({ path }) => matchPath(path, pathname))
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
                <NavLink className={styles.link} to={path} end>
                  {label}
                </NavLink>
              </li>
            ))}
          </ul>
        </nav>
      </header>
      <main className={styles.main} id="main" ref={mainRef} tabIndex={-1} aria-labelledby="page-title">
        <Routes>
          {routes.map(({ path, Page }) => (
            <Route key={path} path={path} element={<Page />} />
          ))}
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </main>
    </div>
  )
}
