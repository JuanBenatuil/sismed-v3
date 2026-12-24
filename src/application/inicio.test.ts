import { describe, expect, it } from 'vitest'
import { MemoryStorage } from '../adapters/memory/MemoryStorage'
import { makeConsultation, makePatient, makePhoto } from '../test/storageContract'
import { finishedConsultations, unfinishedConsultations } from './inicio'

describe('historial de terminadas (#124)', () => {
  it('trae las del perfil activo, de cualquier día, por cuándo se terminaron', async () => {
    const store = new MemoryStorage()
    const mio = makePatient({ profileId: 'yo' })
    const ajeno = makePatient({ profileId: 'otro' })
    await store.savePatient(mio)
    await store.savePatient(ajeno)
    const deAyer = makeConsultation(mio.id, { date: '2026-12-20', finishedAt: '2026-12-20T15:00:00Z' })
    // De hace dos días, terminada hoy.
    const atrasada = makeConsultation(mio.id, { date: '2026-12-19', finishedAt: '2026-12-21T13:00:00Z' })
    await store.saveConsultation(deAyer)
    await store.saveConsultation(atrasada)
    await store.saveConsultation(makeConsultation(mio.id, { date: '2026-12-21' }))
    await store.saveConsultation(
      makeConsultation(ajeno.id, { profileId: 'otro', finishedAt: '2026-12-21T14:00:00Z' }),
    )
    const items = await finishedConsultations(store, 'yo')
    expect(items).toEqual([
      { consultation: atrasada, patient: mio },
      { consultation: deAyer, patient: mio },
    ])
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
