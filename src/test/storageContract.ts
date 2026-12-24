import { describe, expect, it } from 'vitest'
import type { Consultation, Photo } from '../domain/consultation'
import type { Patient } from '../domain/patient'
import type { StoragePort } from '../ports/StoragePort'

let n = 0
export function makePatient(over: Partial<Patient> = {}): Patient {
  n++
  const now = new Date(Date.UTC(2026, 0, 1, 0, 0, n)).toISOString()
  return {
    id: crypto.randomUUID(),
    runBody: 10_000_000 + n,
    name: `Paciente Ficticio ${n}`,
    createdAt: now,
    updatedAt: now,
    ...over,
  }
}

export function makeConsultation(patientId: string, over: Partial<Consultation> = {}): Consultation {
  const now = new Date().toISOString()
  return {
    id: crypto.randomUUID(),
    patientId,
    date: '2026-12-19',
    kind: 'Nasofibroscopía',
    status: 'borrador',
    createdAt: now,
    updatedAt: now,
    ...over,
  }
}

let t = 0
export function makePhoto(consultationId: string, over: Partial<Photo> = {}): Photo {
  t++
  return {
    id: crypto.randomUUID(),
    consultationId,
    takenAt: new Date(Date.UTC(2026, 11, 19, 10, 0, t)).toISOString(),
    selected: true,
    order: t,
    ...over,
  }
}

/** Imagen ficticia (no es una foto real). */
export function fakeImage(text = 'imagen-ficticia') {
  return new Blob([text], { type: 'image/jpeg' })
}

/** Batería que todo adaptador de StoragePort debe pasar (ADR 0003). */
export function storageContract(name: string, makeStore: () => StoragePort) {
  describe(`StoragePort: ${name}`, () => {
    it('guarda y lee un paciente', async () => {
      const store = makeStore()
      const p = makePatient({ email: 'ficticio@ejemplo.cl' })
      await store.savePatient(p)
      expect(await store.getPatient(p.id)).toEqual(p)
      expect(await store.findPatientByRun(p.runBody)).toEqual(p)
      expect(await store.getPatient('no-existe')).toBeUndefined()
    })

    it('actualiza en vez de duplicar', async () => {
      const store = makeStore()
      const p = makePatient()
      await store.savePatient(p)
      await store.savePatient({ ...p, name: 'Nombre Nuevo' })
      const all = await store.listPatients()
      expect(all).toHaveLength(1)
      expect(all[0].name).toBe('Nombre Nuevo')
    })

    it('rechaza dos pacientes con el mismo RUN en el mismo perfil', async () => {
      const store = makeStore()
      const p = makePatient({ profileId: 'perfil-a' })
      await store.savePatient(p)
      await expect(
        store.savePatient(makePatient({ runBody: p.runBody, profileId: 'perfil-a' })),
      ).rejects.toThrow()
    })

    it('el RUN es único dentro de cada perfil, no entre perfiles (#55)', async () => {
      const store = makeStore()
      const a = makePatient({ profileId: 'perfil-a' })
      const b = makePatient({ runBody: a.runBody, profileId: 'perfil-b' })
      await store.savePatient(a)
      await store.savePatient(b)
      expect(await store.findPatientByRun(a.runBody, 'perfil-a')).toEqual(a)
      expect(await store.findPatientByRun(a.runBody, 'perfil-b')).toEqual(b)
      expect(await store.findPatientByRun(a.runBody)).toBeUndefined()
      await expect(
        store.savePatient(makePatient({ runBody: a.runBody, profileId: 'perfil-a' })),
      ).rejects.toThrow()
    })

    it('lista solo los pacientes del perfil pedido (#55)', async () => {
      const store = makeStore()
      const a = makePatient({ profileId: 'perfil-a' })
      const b = makePatient({ profileId: 'perfil-b' })
      const sin = makePatient()
      for (const p of [a, b, sin]) await store.savePatient(p)
      expect((await store.listPatients('perfil-a')).map((p) => p.id)).toEqual([a.id])
      expect(await store.listPatients()).toHaveLength(3)
    })

    it('lista pacientes por actualización más reciente', async () => {
      const store = makeStore()
      const a = makePatient({ updatedAt: '2026-01-01T00:00:00.000Z' })
      const b = makePatient({ updatedAt: '2026-03-01T00:00:00.000Z' })
      await store.savePatient(a)
      await store.savePatient(b)
      expect((await store.listPatients()).map((p) => p.id)).toEqual([b.id, a.id])
    })

    it('guarda consultas y las lista por paciente, más recientes primero', async () => {
      const store = makeStore()
      const p = makePatient()
      const vieja = makeConsultation(p.id, { date: '2026-06-18' })
      const nueva = makeConsultation(p.id, { date: '2026-12-12' })
      await store.saveConsultation(vieja)
      await store.saveConsultation(nueva)
      await store.saveConsultation(makeConsultation('otro'))
      expect(await store.getConsultation(nueva.id)).toEqual(nueva)
      expect((await store.listConsultations(p.id)).map((c) => c.id)).toEqual([nueva.id, vieja.id])
    })

    it('lista las terminadas de todos los días, la última en terminarse primero (#124)', async () => {
      const store = makeStore()
      // Se terminó hoy una de hace dos días: va antes que la de ayer.
      const antigua = makeConsultation('p1', { date: '2026-12-19', finishedAt: '2026-12-21T15:00:00.000Z' })
      const ayer = makeConsultation('p2', { date: '2026-12-20', finishedAt: '2026-12-20T12:00:00.000Z' })
      await store.saveConsultation(ayer)
      await store.saveConsultation(antigua)
      await store.saveConsultation(makeConsultation('p1'))
      await store.saveConsultation(makeConsultation('p1', { imported: { fileName: 'a.pdf', hash: 'x' } }))
      expect((await store.listFinishedConsultations()).map((c) => c.id)).toEqual([antigua.id, ayer.id])
    })

    it('lista los informes enviados desde una fecha, el último envío primero (#125)', async () => {
      const store = makeStore()
      const antes = makeConsultation('p1', { sentAt: '2026-11-01T12:00:00.000Z' })
      const ayer = makeConsultation('p1', { sentAt: '2026-12-20T12:00:00.000Z' })
      // Enviada aunque falte terminarla.
      const hoy = makeConsultation('p2', { sentAt: '2026-12-21T12:00:00.000Z', date: '2026-12-01' })
      for (const c of [antes, ayer, hoy, makeConsultation('p1')]) await store.saveConsultation(c)
      const ids = (await store.listSentConsultations('2026-12-01T00:00:00.000Z')).map((c) => c.id)
      expect(ids).toEqual([hoy.id, ayer.id])
    })

    it('lista las consultas sin terminar, de todos los días, más nuevas primero (#85)', async () => {
      const store = makeStore()
      const ayer = makeConsultation('p1', { date: '2026-12-20', createdAt: '2026-12-20T12:00:00.000Z' })
      const hoy = makeConsultation('p2', { date: '2026-12-21', createdAt: '2026-12-21T15:00:00.000Z' })
      await store.saveConsultation(ayer)
      await store.saveConsultation(hoy)
      // Enviada pero sin "Terminar consulta" sigue abierta (#82).
      const enviada = makeConsultation('p1', { status: 'enviada', createdAt: '2026-12-19T12:00:00.000Z' })
      await store.saveConsultation(enviada)
      await store.saveConsultation(
        makeConsultation('p1', { status: 'enviada', finishedAt: '2026-12-21T16:00:00.000Z' }),
      )
      await store.saveConsultation(
        makeConsultation('p1', { status: 'enviada', imported: { fileName: 'a.pdf', hash: 'x' } }),
      )
      expect((await store.listOpenConsultations()).map((c) => c.id)).toEqual([hoy.id, ayer.id, enviada.id])
    })

    it('guarda fotos con su imagen y las lista por hora de captura', async () => {
      const store = makeStore()
      const tarde = makePhoto('c1', { takenAt: '2026-12-19T10:05:00.000Z' })
      const temprano = makePhoto('c1', { takenAt: '2026-12-19T10:01:00.000Z' })
      await store.addPhoto(tarde, fakeImage('b'))
      await store.addPhoto(temprano, fakeImage('a'))
      await store.addPhoto(makePhoto('c2'), fakeImage('c'))
      expect((await store.listPhotos('c1')).map((p) => p.id)).toEqual([temprano.id, tarde.id])
      expect(await (await store.getPhotoImage(temprano.id))?.text()).toBe('a')
      expect(await store.getPhotoImage('no-existe')).toBeUndefined()
    })

    it('actualiza los datos de una foto sin tocar su imagen', async () => {
      const store = makeStore()
      const p = makePhoto('c1')
      await store.addPhoto(p, fakeImage('x'))
      await store.updatePhoto({ ...p, selected: false, label: 'Cuerda vocal' })
      expect(await store.listPhotos('c1')).toEqual([{ ...p, selected: false, label: 'Cuerda vocal' }])
      expect(await (await store.getPhotoImage(p.id))?.text()).toBe('x')
      await expect(store.updatePhoto(makePhoto('c1'))).rejects.toThrow()
    })

    it('borra una foto con su imagen, sin tocar las demás (#82)', async () => {
      const store = makeStore()
      const a = makePhoto('c1')
      const b = makePhoto('c1')
      await store.addPhoto(a, fakeImage('a'))
      await store.addPhoto(b, fakeImage('b'))
      await store.deletePhoto(a.id)
      expect((await store.listPhotos('c1')).map((p) => p.id)).toEqual([b.id])
      expect(await store.getPhotoImage(a.id)).toBeUndefined()
      expect(await (await store.getPhotoImage(b.id))?.text()).toBe('b')
      await store.deletePhoto('no-existe')
    })

    it('borra una consulta con sus fotos y su PDF, sin tocar las demás (#85)', async () => {
      const store = makeStore()
      const a = makeConsultation('p1')
      const b = makeConsultation('p1')
      await store.saveConsultation(a)
      await store.saveConsultation(b)
      const fa = makePhoto(a.id)
      const fb = makePhoto(b.id)
      await store.addPhoto(fa, fakeImage('a'))
      await store.addPhoto(fb, fakeImage('b'))
      await store.saveReportFile(a.id, new Blob(['pdf-ficticio'], { type: 'application/pdf' }))
      await store.deleteConsultation(a.id)
      expect(await store.getConsultation(a.id)).toBeUndefined()
      expect(await store.listPhotos(a.id)).toEqual([])
      expect(await store.getPhotoImage(fa.id)).toBeUndefined()
      expect(await store.getReportFile(a.id)).toBeUndefined()
      expect((await store.listConsultations('p1')).map((c) => c.id)).toEqual([b.id])
      expect(await (await store.getPhotoImage(fb.id))?.text()).toBe('b')
      await store.deleteConsultation('no-existe')
    })

    it('guarda el PDF de un informe importado y lo reemplaza (#62)', async () => {
      const store = makeStore()
      expect(await store.getReportFile('c1')).toBeUndefined()
      await store.saveReportFile('c1', new Blob(['pdf-ficticio-1'], { type: 'application/pdf' }))
      await store.saveReportFile('c1', new Blob(['pdf-ficticio-2'], { type: 'application/pdf' }))
      expect(await (await store.getReportFile('c1'))?.text()).toBe('pdf-ficticio-2')
    })
  })
}
