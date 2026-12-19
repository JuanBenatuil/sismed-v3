import '@fontsource-variable/atkinson-hyperlegible-next'
import './ui/theme/tokens.css'
import './ui/theme/base.css'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { DexieStorage } from './adapters/local/DexieStorage'
import { App } from './ui/App'

// Pide al navegador no borrar los datos locales por falta de espacio (AGENTS.md §5.4).
void navigator.storage?.persist?.()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App store={new DexieStorage()} />
  </StrictMode>,
)
