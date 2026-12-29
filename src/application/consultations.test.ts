import { describe, expect, it } from 'vitest'
import { MemoryStorage } from '../adapters/memory/MemoryStorage'
import { CONSULTATION_LIMITS, reportPhotos } from '../domain/consultation'
import { DEFAULT_REPORT_TEMPLATE } from '../domain/reportTemplate'
import { fakeImage } from '../test/storageContract'
import {
  addAttachment,
  saveLastStep,
  saveReport,
  startConsultation,
  addPhoto,
  discardConsultation,
  restoreConsultation,
  finishConsultation,
  labelPhoto,
  movePhoto,
  openOrStartConsultation,
  removeAttachment,
  saveReason,
  selectAllPhotos,
  togglePhoto,
} from './consultations'

const now = new Date(2026, 11, 19, 10, 30)

async function setup(n = 0) {
  const store = new MemoryStorage()
  const c = await openOrStartConsultation(store, 'p1', now)
  for (let i = 0; i < n; i++) await addPhoto(store, c.id, fakeImage(String(i)), now)
  await selectAllPhotos(store, await store.listPhotos(c.id), true)
  return { store, c, photos: () => store.listPhotos(c.id) }
}

describe('consultas', () => {
  it('crea un borrador con la fecha local y la plantilla', async () => {
    const { c } = await setup()
    expect(c).toMatchObject({ patientId: 'p1', date: '2026-12-19', status: 'borrador' })
    expect(c.report).toBe(DEFAULT_REPORT_TEMPLATE)
  })

  it('reabre la consulta en curso en vez de duplicarla', async () => {
    const { store, c } = await setup()
    expect((await openOrStartConsultation(store, 'p1', now)).id).toBe(c.id)
    await store.saveConsultation({ ...c, status: 'terminada' })
    expect((await openOrStartConsultation(store, 'p1', now)).id).not.toBe(c.id)
  })

  it('agrega fotos sin elegir, en orden de captura aunque sea el mismo instante', async () => {
    const { store, c, photos } = await setup()
    for (let i = 0; i < 3; i++) await addPhoto(store, c.id, fakeImage(String(i)), now)
    const list = await photos()
    expect(list.every((p) => !p.selected)).toBe(true)
    expect(list.map((p) => p.order)).toEqual([1, 2, 3])
    expect(new Set(list.map((p) => p.takenAt)).size).toBe(3)
  })

  it('rechaza archivos que no son imagen y el exceso de fotos', async () => {
    const { store, c } = await setup()
    const r = await addPhoto(store, c.id, new Blob(['x'], { type: 'application/pdf' }), now)
    expect(r).toEqual({ ok: false, error: 'El archivo no es una imagen.' })
    for (let i = 0; i < CONSULTATION_LIMITS.photosPerConsultation; i++) {
      await addPhoto(store, c.id, fakeImage(), now)
    }
    expect((await addPhoto(store, c.id, fakeImage(), now)).ok).toBe(false)
  })

  it('quita una foto del informe y al volver queda al final', async () => {
    const { store, photos } = await setup(3)
    let [a] = await photos()
    await togglePhoto(store, a, await photos())
    expect(reportPhotos(await photos())).toHaveLength(2)
    ;[a] = await photos()
    await togglePhoto(store, a, await photos())
    expect(reportPhotos(await photos()).at(-1)?.id).toBe(a.id)
  })

  it('quita y vuelve a poner todas las fotos', async () => {
    const { store, photos } = await setup(3)
    await selectAllPhotos(store, await photos(), false)
    expect(reportPhotos(await photos())).toHaveLength(0)
    const [, b] = await photos()
    await togglePhoto(store, b, await photos())
    await selectAllPhotos(store, await photos(), true)
    const ids = (await photos()).map((p) => p.id)
    expect(reportPhotos(await photos()).map((p) => p.id)).toEqual([ids[1], ids[0], ids[2]])
  })

  it('el orden del informe es el orden en que se eligen', async () => {
    const { store, photos } = await setup(3)
    await selectAllPhotos(store, await photos(), false)
    const [a, b, c] = await photos()
    for (const p of [c, a, b]) await togglePhoto(store, p, await photos())
    expect(reportPhotos(await photos()).map((p) => p.id)).toEqual([c.id, a.id, b.id])
  })

  it('reordena las fotos del informe', async () => {
    const { store, photos } = await setup(3)
    const [a, b, c] = reportPhotos(await photos())
    await movePhoto(store, c, reportPhotos(await photos()), -1)
    expect(reportPhotos(await photos()).map((p) => p.id)).toEqual([a.id, c.id, b.id])
    await movePhoto(store, a, reportPhotos(await photos()), -1) // ya es la primera: no hace nada
    expect(reportPhotos(await photos())[0].id).toBe(a.id)
  })

  it('rotula fotos con largo máximo y quita el rótulo vacío', async () => {
    const { store, photos } = await setup(1)
    const [p] = await photos()
    await labelPhoto(store, p, '  ' + 'x'.repeat(100))
    expect((await photos())[0].label).toHaveLength(CONSULTATION_LIMITS.photoLabel)
    await labelPhoto(store, (await photos())[0], '   ')
    expect((await photos())[0]).not.toHaveProperty('label')
  })

  it('guarda el informe con largo máximo', async () => {
    const { store, c } = await setup()
    await saveReport(store, c, 'y'.repeat(CONSULTATION_LIMITS.report + 10), now)
    expect((await store.getConsultation(c.id))?.report).toHaveLength(CONSULTATION_LIMITS.report)
  })

  it('guarda el motivo limpio, con largo máximo, sin pisar el informe (#57)', async () => {
    const { store, c } = await setup()
    await saveReport(store, c, 'Texto del informe', now)
    await saveReason(store, c, '  Disfonía   de 1 año ', now)
    const saved = await store.getConsultation(c.id)
    expect(saved).toMatchObject({ reason: 'Disfonía de 1 año', report: 'Texto del informe' })
    await saveReason(store, c, 'z'.repeat(300), now)
    expect((await store.getConsultation(c.id))?.reason).toHaveLength(CONSULTATION_LIMITS.reason)
    await saveReason(store, c, '   ', now)
    expect(await store.getConsultation(c.id)).not.toHaveProperty('reason')
  })
})

describe('terminar consulta (#82)', () => {
  it('borra las fotos no elegidas y la deja terminada', async () => {
    const { store, c, photos } = await setup(3)
    const [a] = await photos()
    await togglePhoto(store, a, await photos())
    const done = await finishConsultation(store, c)
    expect(done).toMatchObject({ status: 'terminada', finishedAt: expect.any(String) })
    expect((await photos()).map((p) => p.id)).not.toContain(a.id)
    expect(await photos()).toHaveLength(2)
    expect(await store.getPhotoImage(a.id)).toBeUndefined()
    expect(await store.getConsultation(c.id)).toEqual(done)
  })

  it('una consulta ya enviada sigue como enviada', async () => {
    const { store, c } = await setup()
    await store.saveConsultation({ ...c, status: 'enviada' })
    const done = await finishConsultation(store, c)
    expect(done.status).toBe('enviada')
  })
})

describe('descartar consulta (#85)', () => {
  it('manda a la papelera una sin terminar, con sus fotos, pero no una terminada (#127)', async () => {
    const { store, c, photos } = await setup(2)
    const otra = await setup(0)
    await finishConsultation(otra.store, otra.c)
    expect(await discardConsultation(otra.store, otra.c.id)).toBe(false)
    expect(await otra.store.getConsultation(otra.c.id)).toBeTruthy()

    expect(await discardConsultation(store, c.id)).toBe(true)
    const ids = (await photos()).map((p) => p.id)
    expect(ids).toHaveLength(2)
    expect(await store.getConsultation(c.id)).toMatchObject({
      discardedAt: expect.any(String),
      discardedPhotoIds: ids,
    })
    // En la papelera no se edita; al recuperarla queda como estaba.
    await saveReport(store, c, 'No se guarda')
    expect(await restoreConsultation(store, c.id)).toBe(true)
    const { updatedAt: _u, ...antes } = c
    const { updatedAt: _v, ...ahora } = (await store.getConsultation(c.id))!
    expect(ahora).toEqual(antes)
    expect(await photos()).toHaveLength(2)
  })
})

describe('adjuntos (#83)', () => {
  it('se agregan sin repetir y se quitan', async () => {
    const { store, c } = await setup()
    const a = {
      fileId: 'f1',
      name: 'Video del celular 10.42',
      size: 40 * 1024 * 1024,
      link: 'https://drive.ficticio/f1',
      source: 'celular' as const,
      addedAt: now.toISOString(),
    }
    await addAttachment(store, c.id, a)
    await addAttachment(store, c.id, a)
    expect((await store.getConsultation(c.id))?.attachments).toEqual([a])
    await removeAttachment(store, c.id, 'f1')
    expect((await store.getConsultation(c.id))?.attachments).toEqual([])
  })
})

describe('saveLastStep', () => {
  it('guarda el paso sin ganarle a lo escrito en otro PC ni pisar el informe', async () => {
    const store = new MemoryStorage()
    const c = await startConsultation(store, 'p1', new Date('2026-12-01T10:00:00Z'))
    const [saved] = await Promise.all([saveReport(store, c, 'Texto'), saveLastStep(store, c.id, 3)])
    expect(await store.getConsultation(c.id)).toMatchObject({
      report: 'Texto',
      lastStep: 3,
      updatedAt: saved.updatedAt,
    })
  })
})
