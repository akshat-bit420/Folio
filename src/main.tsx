import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './App'
// Self-hosted variable fonts (no CDN links): the mock's Inter for UI and
// Newsreader for display, served from node_modules by Vite.
import '@fontsource-variable/inter'
import '@fontsource-variable/newsreader'
import './index.css'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
) 