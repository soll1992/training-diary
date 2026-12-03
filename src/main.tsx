import '@/styles/global.scss'

import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { HashRouter } from 'react-router'

import { App } from './App'

const root = document.querySelector('#root')

if (root === null) {
  throw new Error('В HTML отсутствует корневой элемент приложения')
}

createRoot(root).render(
  <StrictMode>
    <HashRouter>
      <App />
    </HashRouter>
  </StrictMode>,
)
