import { describe, expect, it } from 'vitest'
import { MemoryStorage } from '../adapters/memory/MemoryStorage'
import { makeConsultation, makePatient, makePhoto } from '../test/storageContract'
import { finishedToday, todaysConsultations, unfinishedConsultations } from './inicio'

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

describe('terminadas hoy (#116)', () => {
  it('van por la hora en que se terminaron, la última primero', async () => {
    const store = new MemoryStorage()
    const p = makePatient({ profileId: 'yo' })
    await store.savePatient(p)
    const day = { date: '2026-12-21', profileId: 'yo' }
    const larga = { createdAt: '2026-12-21T12:00:00Z', finishedAt: '2026-12-21T15:00:00Z' }
    const corta = { createdAt: '2026-12-21T13:00:00Z', finishedAt: '2026-12-21T13:20:00Z' }
    const a = makeConsultation(p.id, { ...day, ...larga })
    const b = makeConsultation(p.id, { ...day, ...corta })
    await store.saveConsultation(a)
    await store.saveConsultation(b)
    await store.saveConsultation(makeConsultation(p.id, day))
    const items = await finishedToday(store, 'yo', new Date(2026, 11, 21, 18))
    expect(items.map((i) => i.consultation.id)).toEqual([a.id, b.id])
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

  it('dice en qué paso quedó cada una, también las antiguas sin el dato', async () => {
    const store = new MemoryStorage()
    const p = makePatient({ profileId: 'yo' })
    await store.savePatient(p)
    const guardada = makeConsultation(p.id, { lastStep: 3, createdAt: '2026-12-21T12:00:00Z' })
    const conFotos = makeConsultation(p.id, { createdAt: '2026-12-21T11:00:00Z' })
    const vacia = makeConsultation(p.id, { createdAt: '2026-12-21T10:00:00Z' })
    for (const c of [guardada, conFotos, vacia]) await store.saveConsultation(c)
    await store.addPhoto(makePhoto(conFotos.id), new Blob(['x'], { type: 'image/jpeg' }))
    const items = await unfinishedConsultations(store, 'yo')
    expect(items.map((i) => i.step)).toEqual([3, 2, 1])
  })
})
