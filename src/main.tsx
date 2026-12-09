import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)

if (import.meta.env.DEV) {
  // Handy for poking at the sim from the browser console during development.
  void Promise.all([import('./engine'), import('./store/ui')]).then(([e, u]) => {
    Object.assign(window, { orbitkit: { engine: e.engine, world: e.world, trails: e.trails, ui: u.useUI } })
  })
}
