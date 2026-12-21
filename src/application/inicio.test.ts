import { describe, expect, it } from 'vitest'
import { MemoryStorage } from '../adapters/memory/MemoryStorage'
import { makeConsultation, makePatient } from '../test/storageContract'
import { todaysConsultations, unfinishedConsultations } from './inicio'

describe('consultas de hoy', () => {
  it('lista solo las de hoy del perfil activo, con su paciente', async () => {
    const store = new MemoryStorage()
    const mio = makePatient({ profileId: 'yo' })
    const ajeno = makePatient({ profileId: 'otro' })
    await store.savePatient(mio)
    await store.savePatient(ajeno)
    const hoy = makeConsultation(mio.id, { date: '2026-12-21', profileId: 'yo' })
    await store.saveConsultation(hoy)
    await store.saveConsultation(makeConsultation(mio.id, { date: '2026-12-20', profileId: 'yo' }))
    await store.saveConsultation(makeConsultation(ajeno.id, { date: '2026-12-21', profileId: 'otro' }))
    const items = await todaysConsultations(store, 'yo', new Date(2026, 11, 21, 10))
    expect(items).toEqual([{ consultation: hoy, patient: mio }])
  })
})

describe('consultas sin terminar (#85)', () => {
  it('lista las sin terminar del perfil activo, de cualquier día', async () => {
    const store = new MemoryStorage()
    const mio = makePatient({ profileId: 'yo' })
    const ajeno = makePatient({ profileId: 'otro' })
    await store.savePatient(mio)
    await store.savePatient(ajeno)
    const ayer = makeConsultation(mio.id, { date: '2026-12-20', createdAt: '2026-12-20T10:00:00Z' })
    const hoy = makeConsultation(mio.id, { date: '2026-12-21', createdAt: '2026-12-21T10:00:00Z' })
    await store.saveConsultation(ayer)
    await store.saveConsultation(hoy)
    await store.saveConsultation(
      makeConsultation(mio.id, { status: 'enviada', finishedAt: '2026-12-21T11:00:00Z' }),
    )
    await store.saveConsultation(makeConsultation(ajeno.id, { profileId: 'otro' }))
    const items = await unfinishedConsultations(store, 'yo')
    expect(items.map((i) => i.consultation.id)).toEqual([hoy.id, ayer.id])
  })
})
