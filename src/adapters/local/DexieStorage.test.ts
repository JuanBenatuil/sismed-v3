// @vitest-environment node
// (Blob de Node: el de jsdom no se puede clonar en IndexedDB)
import 'fake-indexeddb/auto'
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
})
