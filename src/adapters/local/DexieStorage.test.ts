// @vitest-environment node
// (Blob de Node: el de jsdom no se puede clonar en IndexedDB)
import 'fake-indexeddb/auto'
import Dexie from 'dexie'
import { describe, expect, it } from 'vitest'
import { makePatient, storageContract } from '../../test/storageContract'
import { DexieStorage } from './DexieStorage'

storageContract('DexieStorage', () => new DexieStorage(`test-${crypto.randomUUID()}`))

describe('DexieStorage', () => {
  it('conserva los datos al reabrir la base', async () => {
    const name = `test-${crypto.randomUUID()}`
    const first = new DexieStorage(name)
    const p = makePatient()
    await first.savePatient(p)
    first.close()
    expect(await new DexieStorage(name).getPatient(p.id)).toEqual(p)
  })
  it('al pasar a la v3 conserva los pacientes y deja repetir el RUN en otro perfil (#55)', async () => {
    const name = `test-${crypto.randomUUID()}`
    const old = new Dexie(name)
    old.version(1).stores({ patients: 'id, &runBody, updatedAt', consultations: 'id, patientId, date' })
    old.version(2).stores({ photos: 'id, consultationId', photoImages: 'id' })
    const p = makePatient()
    await old.table('patients').put(p)
    old.close()

    const store = new DexieStorage(name)
    expect(await store.listPatients()).toEqual([p])
    expect(await store.findPatientByRun(p.runBody)).toEqual(p)
    await store.savePatient({ ...p, profileId: 'perfil-a' })
    await store.savePatient(makePatient({ runBody: p.runBody, profileId: 'perfil-b' }))
    expect(await store.listPatients('perfil-a')).toEqual([{ ...p, profileId: 'perfil-a' }])
    expect(await store.listPatients()).toHaveLength(2)
  })
})
