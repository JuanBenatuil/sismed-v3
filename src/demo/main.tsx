/**
 * Modo de prueba (`npm run demo`, #116): la app con pacientes inventados, correo simulado y sin Google.
 * No entra en la publicación: `demo.html` no está en las entradas de `vite.config.ts`.
 */
import '@fontsource-variable/atkinson-hyperlegible-next'
import '../ui/theme/tokens.css'
import '../ui/theme/base.css'
import Dexie from 'dexie'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { DexieStorage } from '../adapters/local/DexieStorage'
import { DexieSyncState } from '../adapters/local/DexieSyncState'
import { MemoryCloud } from '../adapters/memory/MemoryCloud'
import { SyncingStorage } from '../application/backup'
import type { AuthPort } from '../ports/AuthPort'
import { App } from '../ui/App'
import { applyTextSize, applyTheme, watchSystemTheme } from '../ui/appTheme'
import { BackupController } from '../ui/backup'
import { loadProfiles, saveProfiles } from '../ui/profiles'
import { BLOQUE } from './bloque'
import { DEMO_PROFILES, seed } from './seed'

const DB = 'sismed-demo'
const SYNC_DB = 'sismed-demo-sync'

async function start() {
  // Los perfiles viven en localStorage, que se comparte por puerto: nunca pisar los de la app real.
  if (location.port !== '5180') throw new Error('La prueba solo corre con "npm run demo" (puerto 5180).')
  document.title = `SisMed · ${BLOQUE}`

  if (new URLSearchParams(location.search).has('reiniciar')) {
    await Promise.all([Dexie.delete(DB), Dexie.delete(SYNC_DB)])
    localStorage.clear()
    history.replaceState(null, '', '/')
  }
  applyTheme()
  applyTextSize()
  watchSystemTheme()

  const local = new DexieStorage(DB)
  if (!loadProfiles().length) {
    await seed(local)
    saveProfiles(DEMO_PROFILES)
  }

  const auth: AuthPort = {
    email: () => 'consulta@ejemplo.cl',
    hasToken: () => true,
    prepare: async () => {},
    ready: () => true,
    connect: async () => 'consulta@ejemplo.cl',
    renew: async () => {},
    disconnect: () => {},
    onChange: () => () => {},
  }
  const sync = new DexieSyncState(SYNC_DB)
  let backup: BackupController | undefined
  const store = new SyncingStorage(local, sync, () => backup?.schedule())
  backup = new BackupController({
    store,
    local,
    sync,
    cloud: new MemoryCloud(),
    // El correo no sale de este equipo.
    mail: { send: () => new Promise((done) => setTimeout(done, 700)) },
    auth,
    profiles: { list: loadProfiles, merge: () => {} },
  })
  backup.start()

  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <App store={store} backup={backup} />
    </StrictMode>,
  )
}

start().catch((e: Error) => {
  document.getElementById('root')!.textContent = e.message
})
