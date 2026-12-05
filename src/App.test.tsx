import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { HashRouter } from 'react-router'
import { afterEach, describe, expect, it } from 'vitest'

import { App } from './App'

const openApp = (hash: string) => {
  globalThis.history.replaceState(null, '', `/${hash}`)

  render(
    <HashRouter>
      <App />
    </HashRouter>,
  )
}

describe('Навигация дневника', () => {
  afterEach(() => {
    cleanup()
    globalThis.history.replaceState(null, '', '/')
    delete document.documentElement.dataset.theme
    localStorage.removeItem('training-diary:theme:v1')
  })

  it('переходит с главной к тренировке и переносит фокус', () => {
    openApp('')

    screen.getByRole('heading', { level: 1, name: 'Дневник тренировок' })
    fireEvent.click(screen.getByRole('link', { name: 'Тренировка' }))

    expect(globalThis.location.hash).toBe('#/workout')
    screen.getByRole('link', { name: 'Тренировка', current: 'page' })
    expect(document.activeElement).toBe(screen.getByRole('main', { name: 'Тренировка' }))
  })

  it.each([
    { hash: '#/history', title: 'История' },
    { hash: '#/backup', title: 'Резервная копия' },
  ])('открывает $hash по прямому адресу', ({ hash, title }) => {
    openApp(hash)

    screen.getByRole('heading', { level: 1, name: title })
    screen.getByRole('link', { name: title, current: 'page' })
    expect(document.title).toBe(`${title} · Дневник тренировок`)
  })

  it('заменяет неизвестный маршрут главной страницей', () => {
    openApp('#/missing')

    screen.getByRole('heading', { level: 1, name: 'Дневник тренировок' })
    expect(globalThis.location.hash).toBe('#/')
  })

  it('сохраняет выбранную на главной тему при переходе между экранами', () => {
    openApp('')

    fireEvent.click(screen.getByRole('button', { name: 'Включить светлую тему' }))
    fireEvent.click(screen.getByRole('link', { name: 'История' }))
    fireEvent.click(screen.getByRole('link', { name: 'Главная' }))

    expect(localStorage.getItem('training-diary:theme:v1')).toBe('light')
    fireEvent.click(screen.getByRole('button', { name: 'Включить тёмную тему' }))

    expect(screen.getByRole('button', { name: 'Включить светлую тему' })).toBeDefined()
    expect(localStorage.getItem('training-diary:theme:v1')).toBe('dark')
  })
})
