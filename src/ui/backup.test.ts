import { describe, expect, it } from 'vitest'
import { MemoryCloud } from '../adapters/memory/MemoryCloud'
import { MemoryStorage } from '../adapters/memory/MemoryStorage'
import { MemorySyncState } from '../adapters/memory/MemorySyncState'
import { SyncingStorage } from '../application/backup'
import { newProfile, type Profile } from '../domain/profile'
import { NeedsReconnect } from '../ports/CloudPort'
import { fakeAuth } from '../test/fakeAuth'
import { makePatient } from '../test/storageContract'
import { BackupController } from './backup'

function setup() {
  const sync = new MemorySyncState()
  const local = new MemoryStorage()
  const store = new SyncingStorage(local, sync)
  const cloud = new MemoryCloud()
  const auth = fakeAuth()
  let profiles: Profile[] = [newProfile('Dra. Ficticia', { name: '', specialty: '', contact: '' })]
  const backup = new BackupController({
    store,
    local,
    sync,
    cloud,
    auth,
    profiles: { list: () => profiles, merge: (m) => (profiles = m) },
  })
  return { sync, store, cloud, auth, backup }
}

describe('BackupController', () => {
  it('sin cuenta no sube y cuenta lo pendiente', async () => {
    const { store, cloud, backup } = setup()
    await store.savePatient(makePatient())
    await backup.run()
    expect(backup.getState()).toMatchObject({ email: null, pending: 1, phase: 'idle' })
    expect(cloud.appFiles.size).toBe(0)
  })

  it('al conectar sube lo pendiente y los perfiles', async () => {
    const { store, cloud, backup } = setup()
    await store.savePatient(makePatient())
    await backup.connect()
    expect(backup.getState()).toMatchObject({ email: 'cuenta@ejemplo.cl', pending: 0, phase: 'idle' })
    expect(cloud.appFiles.has('perfiles.json')).toBe(true)
  })

  it('con el acceso vencido espera un clic y "Subir ahora" lo renueva', async () => {
    const { store, auth, backup } = setup()
    await backup.connect()
    auth.token = false
    await store.savePatient(makePatient())
    await backup.run()
    expect(backup.getState()).toMatchObject({ pending: 1, phase: 'needsClick' })
    await backup.uploadNow()
    expect(auth.renewals).toBe(1)
    expect(backup.getState()).toMatchObject({ pending: 0, phase: 'idle' })
  })

  it('si Drive rechaza el token queda esperando un clic sin perder nada', async () => {
    const { store, cloud, backup } = setup()
    await backup.connect()
    await store.savePatient(makePatient())
    cloud.fail = () => new NeedsReconnect()
    await backup.run()
    expect(backup.getState()).toMatchObject({ pending: 1, phase: 'needsClick' })
  })
})
