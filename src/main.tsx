import '@fontsource-variable/atkinson-hyperlegible-next'
import './ui/theme/tokens.css'
import './ui/theme/base.css'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { GoogleAuth } from './adapters/google/GoogleAuth'
import { DexieStorage } from './adapters/local/DexieStorage'
import { DexieSyncState } from './adapters/local/DexieSyncState'
import { SyncingStorage } from './application/backup'
import { App } from './ui/App'
import { BackupController } from './ui/backup'
import { loadProfiles, PROFILES_EVENT, saveProfiles } from './ui/profiles'
import { mergeProfiles } from './domain/profile'

// Pide al navegador no borrar los datos locales por falta de espacio (AGENTS.md §5.4).
void navigator.storage?.persist?.()

// Local primero; cada cambio queda en la bandeja de salida y se respalda en Drive (ADR 0004).
const sync = new DexieSyncState()
const auth = new GoogleAuth()
let backup: BackupController | undefined
const local = new DexieStorage()
const store = new SyncingStorage(local, sync, () => backup?.schedule())
backup = new BackupController({
  store,
  local,
  sync,
  cloud: auth.drive,
  mail: auth.mail,
  auth,
  profiles: {
    list: loadProfiles,
    merge: (merged) => {
      saveProfiles(mergeProfiles(loadProfiles(), merged))
      window.dispatchEvent(new Event(PROFILES_EVENT))
    },
  },
})
backup.start()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App store={store} backup={backup} />
  </StrictMode>,
)
