import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router'
import './index.css'
import App from './App.tsx'
import { loadPractice } from './practiceLoader'
import { warmUpApi } from './api/client'
import { applyCosmetics } from './components/cosmetics'

warmUpApi()
// The player's theme and digits before anything renders, so the page doesn't flash the default.
applyCosmetics()

/**
 * A public page arrives prerendered (scripts/prerender.mjs) and stays on screen until the app's
 * first render replaces it. A practice page waits for practice to load, so that render is the page
 * rather than a spinner. The prerendered page holds its animations until now, so they play once.
 */
function start() {
  const root = document.getElementById('root')!
  root.removeAttribute('data-prerendered')
  createRoot(root).render(
    <StrictMode>
      <BrowserRouter>
        <App />
      </BrowserRouter>
    </StrictMode>,
  )
}

if (location.pathname.startsWith('/practice')) loadPractice().catch(() => undefined).finally(start)
else start()
