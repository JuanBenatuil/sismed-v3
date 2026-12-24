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
import type { MailPort } from '../ports/MailPort'
import { App } from '../ui/App'
import { applyTextSize, applyTheme, watchSystemTheme } from '../ui/appTheme'
import { BackupController } from '../ui/backup'
import { loadProfiles, saveProfiles } from '../ui/profiles'
import { BLOQUE } from './bloque'
import { DEMO_PROFILES, seed } from './seed'

const DB = 'sismed-demo'
const SYNC_DB = 'sismed-demo-sync'

/**
 * El correo no sale de este equipo. Para probar Enviados (#125): si la dirección dice "rebota", rebota
 * al tiro; si dice "nada", nunca contestan; cualquier otra contesta a los 20 segundos.
 */
const demoMail: MailPort = {
  async send(mail) {
    await new Promise((done) => setTimeout(done, 700))
    const what = /rebota/i.test(mail.to) ? 'rebote' : /nada/i.test(mail.to) ? 'nada' : 'respuesta'
    return { threadId: `${what}-${Date.now()}` }
  },
  async readThread(threadId) {
    const [what, sent] = threadId.split('-')
    const at = (ms: number) => new Date(Number(sent) + ms).toISOString()
    const own = { kind: 'propio' as const, at: at(0) }
    if (what === 'rebote') return [own, { kind: 'rebote', at: at(1000) }]
    if (what === 'respuesta' && Date.now() > Number(sent) + 20_000)
      return [own, { kind: 'respuesta', at: at(20_000) }]
    return [own]
  },
}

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

  // `/?sin-permiso`: como cuando vence el permiso de Google. Nada sube hasta apretar "Subir ahora" (#127).
  let allowed = !new URLSearchParams(location.search).has('sin-permiso')
  const cloud = new MemoryCloud()
  const put = cloud.putAppFile.bind(cloud)
  cloud.putAppFile = async (...args) => {
    // Con demora, para alcanzar a ver el avance.
    if (args[0].startsWith('foto-')) await new Promise((done) => setTimeout(done, 600))
    return put(...args)
  }
  // `/?drive-lleno`: ningún PDF entra, para ver el aviso de que la subida no avanza (#133).
  const full = new URLSearchParams(location.search).has('drive-lleno')
  const putPdf = cloud.putFile.bind(cloud)
  cloud.putFile = async (...args) => {
    await new Promise((done) => setTimeout(done, 600))
    if (full) throw new Error('El Google Drive está lleno. Libera espacio.')
    return putPdf(...args)
  }

  const auth: AuthPort = {
    email: () => 'consulta@ejemplo.cl',
    hasToken: () => allowed,
    prepare: async () => {},
    // Solo "Subir ahora" devuelve el permiso; en la app real, cualquier botón lo intenta.
    ready: () => allowed,
    connect: async () => 'consulta@ejemplo.cl',
    renew: async () => {
      allowed = true
    },
    canTrack: () => localStorage.getItem('demo-seguimiento') === '1',
    enableTracking: async () => {
      localStorage.setItem('demo-seguimiento', '1')
      return true
    },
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
    cloud,
    mail: demoMail,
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
