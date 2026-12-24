import { afterEach, describe, expect, it, vi } from 'vitest'
import { MemoryCloud } from '../adapters/memory/MemoryCloud'
import { MemoryStorage } from '../adapters/memory/MemoryStorage'
import { MemorySyncState } from '../adapters/memory/MemorySyncState'
import {
  hasUnseenPhotos,
  isDiscarded,
  isFinished,
  TRASH_DAYS,
  type Consultation,
  type Photo,
} from '../domain/consultation'
import type { Patient } from '../domain/patient'
import { fakeImage, makeConsultation, makePatient, makePhoto } from '../test/storageContract'
import { fingerprint, queueReportMail, queueReportPdf, runBackup, SyncingStorage } from './backup'
import {
  addPhoto,
  discardConsultation,
  finishConsultation,
  restoreConsultation,
  saveReport,
  togglePhoto,
} from './consultations'
import { runPull } from './pull'

/** Un PC con la misma cuenta. `skewMs`: su reloj está adelantado o atrasado. */
function pc(shared: MemoryCloud, skewMs = 0) {
  const cloud = new MemoryCloud()
  shared.shareWith(cloud)
  const local = new MemoryStorage()
  const sync = new MemorySyncState()
  const store = new SyncingStorage(local, sync)
  const ctx = { local, sync, cloud, store, profileName: () => 'Dra Ficticia' }
  const pull = (full = false) => runPull({ ...ctx, full, now: () => new Date(Date.now() + skewMs) })
  return {
    cloud,
    local,
    sync,
    store,
    pull,
    push: () => runBackup(ctx),
    /** Una pasada como las de la app: traer y después subir. */
    async pass(full = false) {
      const r = await pull(full)
      await runBackup(ctx)
      return r
    },
    open: async () =>
      (await local.listOpenConsultations())
        .filter((c) => !isDiscarded(c))
        .map((c) => c.id)
        .sort(),
    trash: async () => (await local.listOpenConsultations()).filter(isDiscarded).map((c) => c.id),
    images: async (id: string) => {
      const all = await Promise.all((await local.listPhotos(id)).map((p) => local.getPhotoImage(p.id)))
      return all.filter(Boolean).length
    },
  }
}
type Pc = ReturnType<typeof pc>

function twoPcs(skewMs = 0) {
  const cloud = new MemoryCloud()
  return { cloud, a: pc(cloud), b: pc(cloud, skewMs) }
}

async function settle(pcs: Pc[], full = false, rounds = 4) {
  for (let i = 0; i < rounds; i++) for (const x of pcs) await x.pass(full)
}

const pdf = () => new Blob(['%PDF'], { type: 'application/pdf' })

async function shared(a: Pc, b: Pc, over: Partial<Consultation> = {}) {
  const p = makePatient()
  const c = makeConsultation(p.id, over)
  await a.store.savePatient(p)
  await a.store.saveConsultation(c)
  await settle([a, b])
  expect(await b.open()).toContain(c.id)
  return { p, c }
}

afterEach(() => vi.useRealTimers())

describe('los dos PCs terminan iguales (#95)', () => {
  it('un descarte que este PC se saltó se corrige solo en la pasada siguiente', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    const { a, b } = twoPcs()
    const { c } = await shared(a, b)
    await discardConsultation(a.store, c.id)
    await a.pass()
    // B pasó horas mirando la nube con una versión que no conocía los descartes.
    vi.setSystemTime(Date.now() + 5 * 3600_000)
    await b.sync.setRemoteId('pull:last', new Date().toISOString())
    await b.sync.setRemoteId('cursor:hidden', new Date().toISOString())
    await b.pass()
    expect(await b.open()).toEqual([])
    await settle([a, b])
    expect(await a.open()).toEqual([])
  })

  it.each([5, -5])('con el reloj de un PC corrido %i minutos, nada se pierde', async (min) => {
    const { a, b } = twoPcs(min * 60_000)
    const { p, c } = await shared(a, b)
    const nueva = makeConsultation(p.id)
    await a.store.saveConsultation(nueva)
    await discardConsultation(a.store, c.id)
    await a.pass()
    await b.pass()
    expect(await b.open()).toEqual([nueva.id])
  })

  it('guardar en una consulta descartada en el otro PC no la revive', async () => {
    const { a, b } = twoPcs()
    const { c } = await shared(a, b)
    await discardConsultation(a.store, c.id)
    await a.pass()
    await b.pass()
    await saveReport(b.store, c, 'Texto que quedó escribiéndose')
    await settle([a, b])
    expect(await a.open()).toEqual([])
    expect(await b.open()).toEqual([])
  })

  it('el mismo RUN registrado en los dos PCs no deja consultas afuera', async () => {
    const { a, b } = twoPcs()
    const pa = makePatient({ runBody: 12345678, name: 'Ficticio A' })
    const pb = makePatient({ runBody: 12345678, name: 'Ficticio B' })
    const ca = makeConsultation(pa.id)
    const cb = makeConsultation(pb.id)
    await a.store.savePatient(pa)
    await a.store.saveConsultation(ca)
    await b.store.savePatient(pb)
    await b.store.saveConsultation(cb)
    await settle([a, b], true)
    expect(await a.open()).toEqual([ca.id, cb.id].sort())
    expect(await b.open()).toEqual([ca.id, cb.id].sort())
    // Cada PC la muestra en su propia ficha del paciente, y no se pelean por el id.
    expect((await a.local.getConsultation(cb.id))?.patientId).toBe(pa.id)
    expect((await b.local.getConsultation(ca.id))?.patientId).toBe(pb.id)
    expect(await a.sync.list()).toEqual([])
    expect(await b.sync.list()).toEqual([])
  })

  it('una foto que no está en la nube no hace recargar todo en cada pasada, y vuelve a subirse sola', async () => {
    const { a, b } = twoPcs()
    const { c } = await shared(a, b)
    const f = makePhoto(c.id)
    await a.store.addPhoto(f, fakeImage('f'))
    const item = (await a.sync.list()).find((i) => i.kind === 'photo')!
    await a.sync.done(item.key, item.at) // se perdió de la bandeja
    await a.push()
    expect(await b.pass()).toMatchObject({ incomplete: true, consultations: 0 })
    expect(await b.pass()).toMatchObject({ incomplete: true, consultations: 0 })
    await a.pass()
    await b.pass()
    expect(await b.local.listPhotos(c.id)).toEqual([f])
  })

  it('lo que está abierto aquí y no llegó a la nube se vuelve a subir', async () => {
    const { a, b } = twoPcs()
    const p = makePatient()
    const c = makeConsultation(p.id)
    const f = makePhoto(c.id)
    // Quedó en el equipo, pero nunca entró a la bandeja de salida.
    await a.local.savePatient(p)
    await a.local.saveConsultation(c)
    await a.local.addPhoto(f, fakeImage('f'))
    await settle([a, b])
    expect(await b.open()).toEqual([c.id])
    expect(await b.local.listPhotos(c.id)).toEqual([f])
  })

  it('que la carpeta oculta desaparezca no borra nada: se vuelve a subir', async () => {
    const { a, b, cloud } = twoPcs()
    const { c } = await shared(a, b)
    cloud.hidden.clear() // alguien desconectó SisMed desde Drive
    await settle([a, b])
    expect(await a.open()).toEqual([c.id])
    expect(await b.open()).toEqual([c.id])
    expect([...cloud.appFiles.keys()]).toContain(`abierta-${c.id}.json`)
  })

  it('terminar en un PC sin internet y descartar en el otro: vale la terminada', async () => {
    const { a, b } = twoPcs()
    const { c } = await shared(a, b)
    await finishConsultation(a.store, c)
    await queueReportPdf(a.sync, c.id, pdf())
    await discardConsultation(b.store, c.id)
    await b.pass()
    await settle([a, b])
    for (const x of [a, b]) expect((await x.local.getConsultation(c.id))?.finishedAt).toBeTruthy()
  })

  it('terminar aquí no borra una foto del otro PC que todavía no llegaba', async () => {
    const { a, b } = twoPcs()
    const { c } = await shared(a, b)
    const f = makePhoto(c.id)
    await a.store.addPhoto(f, fakeImage('no-vista'))
    await finishConsultation(b.store, c)
    await queueReportPdf(b.sync, c.id, pdf())
    await settle([b, a])
    expect(await (await a.local.getPhotoImage(f.id))!.text()).toBe('no-vista')
    expect((await a.local.listPhotos(c.id))[0].selected).toBe(false) // fuera del informe
  })

  it('si otro PC cambió la ficha recién, no la pisa: primero la une', async () => {
    const { a, b } = twoPcs()
    const { c } = await shared(a, b)
    const fa = makePhoto(c.id)
    await a.store.addPhoto(fa, fakeImage('a'))
    await b.store.saveConsultation({
      ...c,
      report: 'Desde B',
      updatedAt: new Date(Date.now() + 5).toISOString(),
    })
    await a.push()
    expect(await b.push()).toMatchObject({ retry: true, failed: 0 }) // B no había traído lo de A
    await settle([b, a])
    for (const x of [a, b]) {
      expect((await x.local.getConsultation(c.id))?.report).toBe('Desde B')
      expect((await x.local.listPhotos(c.id)).map((p) => p.id)).toEqual([fa.id])
    }
  })

  it('una terminada llega al otro PC con sus fotos elegidas, aunque nunca la vio abierta', async () => {
    const { a, b, cloud } = twoPcs()
    await b.pass(true)
    const p = makePatient()
    const c = makeConsultation(p.id)
    const f = makePhoto(c.id)
    await a.store.savePatient(p)
    await a.store.saveConsultation(c)
    await a.store.addPhoto(f, fakeImage('f'))
    await finishConsultation(a.store, c)
    await queueReportPdf(a.sync, c.id, pdf())
    await a.pass()
    await b.pass()
    expect((await b.local.getConsultation(c.id))?.finishedAt).toBeTruthy()
    expect(await (await b.local.getPhotoImage(f.id))!.text()).toBe('f')
    expect(cloud.paths()).toHaveLength(2)
  })
})

describe('papelera (#127)', () => {
  const fotos = async (x: Pc, id: string, n: number) => {
    for (let i = 0; i < n; i++) await addPhoto(x.store, id, fakeImage(`f${i}`))
  }
  const days = (n: number) => vi.setSystemTime(Date.now() + n * 24 * 3600_000)

  it('descartar no borra nada: se recupera con sus fotos desde cualquiera de los PCs', async () => {
    const { a, b } = twoPcs()
    const { c } = await shared(a, b, { report: 'Escrito' })
    await fotos(a, c.id, 12)
    await settle([a, b])
    await discardConsultation(a.store, c.id)
    await settle([a, b])
    for (const x of [a, b]) {
      expect(await x.open()).toEqual([])
      expect(await x.trash()).toEqual([c.id])
      expect(await x.images(c.id)).toBe(12)
    }
    await restoreConsultation(b.store, c.id)
    await settle([b, a])
    for (const x of [a, b]) {
      expect(await x.open()).toEqual([c.id])
      expect(await x.images(c.id)).toBe(12)
      expect((await x.local.getConsultation(c.id))?.report).toBe('Escrito')
      expect(await x.sync.list()).toEqual([])
    }
  })

  it.each([true, false])(
    'descartar en un PC lo que en el otro tiene fotos sin subir no las pierde (subió primero A: %s)',
    async (aFirst) => {
      const { a, b } = twoPcs()
      const { c } = await shared(a, b)
      await fotos(a, c.id, 12) // el permiso de A venció: no suben
      expect(await b.images(c.id)).toBe(0)
      await discardConsultation(b.store, c.id)
      if (!aFirst) await b.pass()
      const r = await a.pass()
      if (!aFirst) expect(r.warnings.join()).toMatch(/12 fotos que ahí no se vieron/)
      await settle([a, b])
      for (const x of [a, b]) {
        expect(await x.open()).toEqual([c.id])
        expect(await x.images(c.id)).toBe(12)
      }
    },
  )

  it('una foto tomada mientras el otro PC descartaba saca la consulta de la papelera', async () => {
    const { a, b } = twoPcs()
    const { c } = await shared(a, b)
    await fotos(a, c.id, 2)
    await settle([a, b])
    await discardConsultation(b.store, c.id)
    await settle([b, a])
    expect(await addPhoto(a.store, c.id, fakeImage('nueva'))).toMatchObject({ ok: true })
    await settle([a, b])
    expect(await b.open()).toEqual([c.id])
    expect(await b.images(c.id)).toBe(3)
  })

  it('escribir en un PC no deshace el descarte del otro, y lo escrito queda', async () => {
    const { a, b } = twoPcs()
    const { c } = await shared(a, b)
    await discardConsultation(a.store, c.id)
    await saveReport(b.store, c, 'Escrito después', new Date(Date.now() + 1000))
    await settle([a, b])
    for (const x of [a, b]) {
      expect(await x.trash()).toEqual([c.id])
      expect((await x.local.getConsultation(c.id))?.report).toBe('Escrito después')
    }
  })

  it('a los 30 días se borra en la nube y en los dos PCs, no antes', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    const { a, b, cloud } = twoPcs()
    const { p, c } = await shared(a, b)
    await fotos(a, c.id, 3)
    await discardConsultation(a.store, c.id)
    await settle([a, b])
    days(TRASH_DAYS - 1)
    await a.store.savePatient(p) // actividad: la hora de Drive avanza
    await settle([a, b], true)
    expect(await b.images(c.id)).toBe(3)
    days(2)
    await a.store.savePatient(p)
    await settle([a, b], true)
    for (const x of [a, b]) {
      expect(await x.local.getConsultation(c.id)).toBeUndefined()
      expect(await x.images(c.id)).toBe(0)
      expect(await x.sync.list()).toEqual([])
    }
    expect([...cloud.appFiles.keys()].filter((n) => !n.startsWith('paciente-'))).toEqual([
      `descartada-${c.id}.json`,
    ])
  })

  it('un PC con el reloj un año adelantado no vacía la papelera', async () => {
    const { a, b } = twoPcs(365 * 24 * 3600_000)
    const { c } = await shared(a, b)
    await fotos(a, c.id, 3)
    await discardConsultation(a.store, c.id)
    await settle([a, b], true)
    expect(await a.images(c.id)).toBe(3)
    expect(await b.trash()).toEqual([c.id])
  })

  it('si se recuperó sin internet y el otro PC ya la borró, vuelve con sus fotos y sin duplicarse', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    const { a, b } = twoPcs()
    const { p, c } = await shared(a, b)
    await fotos(a, c.id, 3)
    await discardConsultation(a.store, c.id)
    await settle([a, b])
    await restoreConsultation(b.store, c.id) // b queda sin internet
    days(TRASH_DAYS + 1)
    await a.store.savePatient(p)
    await settle([a], true)
    expect(await a.local.getConsultation(c.id)).toBeUndefined()
    await settle([b, a], true)
    for (const x of [a, b]) {
      expect(await x.open()).toEqual([`${c.id}-r`])
      expect(await x.images(`${c.id}-r`)).toBe(3)
      expect(await x.sync.list()).toEqual([])
    }
  })

  it('el correo y el PDF pendientes de una descartada no salen', async () => {
    const { a, b, cloud } = twoPcs()
    const { c } = await shared(a, b)
    await queueReportPdf(a.sync, c.id, pdf())
    await a.pass()
    expect(cloud.files.size).toBe(1)
    await queueReportMail(a.sync, c.id, pdf(), {
      to: 'x@ejemplo.cl',
      subject: '',
      text: '',
      fileName: 'i.pdf',
    })
    await discardConsultation(a.store, c.id)
    await a.pass()
    expect(await a.sync.list()).toEqual([])
    expect(cloud.files.size).toBe(0)
    expect(cloud.trash.size).toBe(1)
  })
})

/** Deja en la nube y en los PCs lo que dejaba la v23: `consulta.json` y fotos visibles. */
async function v23(cloud: MemoryCloud, pcs: Pc[], p: Patient, c: Consultation, photos: Photo[]) {
  const folder = await cloud.ensureFolder(['SisMed', 'Dra Ficticia', p.name, `${c.date} ${c.kind}`])
  const body = JSON.stringify({ version: 1, consultation: c, patient: p, photos })
  const file = await cloud.putFile(folder, 'consulta.json', new Blob([body]))
  const ids: string[] = []
  for (const f of photos)
    ids.push(await cloud.putFile(folder, `foto x ${f.id.slice(0, 6)}.jpg`, fakeImage(f.id)))
  const sorted = [...photos].sort((x, y) => x.id.localeCompare(y.id))
  for (const x of pcs) {
    await x.local.savePatient(p)
    await x.local.saveConsultation(c)
    for (const f of photos) await x.local.addPhoto(f, fakeImage(f.id))
    await x.sync.setRemoteId(`folder:${c.id}`, folder)
    await x.sync.setRemoteId(`file:consulta:${c.id}`, file)
    for (const [i, f] of photos.entries()) await x.sync.setRemoteId(`file:photo:${f.id}`, ids[i])
    await x.sync.setRemoteId(`synced:consultation:${c.id}`, fingerprint(JSON.stringify({ c, sorted })))
  }
  return { folder, file }
}

describe('traspaso de las consultas de versiones anteriores (#95)', () => {
  it('las abiertas pasan a la carpeta oculta y lo visible va a la papelera solo cuando ya están ahí', async () => {
    const { a, b, cloud } = twoPcs()
    const p = makePatient()
    const c = makeConsultation(p.id)
    const fotos = [makePhoto(c.id), makePhoto(c.id)]
    await v23(cloud, [a], p, c, fotos)
    const put = cloud.putAppFile.bind(cloud)
    let falla = true
    a.cloud.putAppFile = b.cloud.putAppFile = async (name, content, id) => {
      if (falla && name.includes(fotos[1].id)) throw new Error('Drive respondió 500')
      return put(name, content, id)
    }
    await settle([a, b], true)
    expect(cloud.files.size).toBe(3) // falta una foto en lo oculto: no se toca lo visible
    falla = false
    await settle([a, b], true)
    expect(cloud.files.size).toBe(0)
    expect(cloud.trash.size).toBe(3)
    expect(await b.open()).toEqual([c.id])
    for (const f of fotos) expect(await (await b.local.getPhotoImage(f.id))!.text()).toBe(f.id)

    // Y se puede terminar: las fotos vuelven a la carpeta visible.
    await finishConsultation(b.store, c)
    await queueReportPdf(b.sync, c.id, pdf())
    await settle([b, a], true)
    expect(cloud.paths()).toHaveLength(3)
    expect((await a.local.getConsultation(c.id))?.finishedAt).toBeTruthy()
  })

  it('las terminadas quedan como están y un PC nuevo las trae igual', async () => {
    const { a, b, cloud } = twoPcs()
    const p = makePatient()
    const c = makeConsultation(p.id, { status: 'terminada', finishedAt: '2026-12-21T19:20:00.000Z' })
    const f = makePhoto(c.id)
    await v23(cloud, [a], p, c, [f])
    await settle([a, b], true)
    expect(cloud.files.size).toBe(2)
    expect([...cloud.appFiles.keys()].filter((n) => !n.startsWith('paciente-'))).toEqual([])
    expect((await b.local.getConsultation(c.id))?.finishedAt).toBeTruthy()
    expect(await b.local.listPhotos(c.id)).toEqual([f])
    expect(await a.sync.list()).toEqual([])
  })

  it('el caso real: descartadas en un PC con la v23, siguen en el otro hasta actualizar', async () => {
    const { a, b, cloud } = twoPcs()
    const p = makePatient()
    const [x, y, z] = [makeConsultation(p.id), makeConsultation(p.id), makeConsultation(p.id)]
    for (const c of [x, y]) {
      const { file } = await v23(cloud, [a], p, c, [])
      await cloud.trashFile(file)
      await cloud.writeAppFile(`descartada-${c.id}.json`, JSON.stringify({ id: c.id }))
    }
    await v23(cloud, [a, b], p, z, [])
    await a.sync.setRemoteId('pull:last', new Date().toISOString())
    await settle([a, b], true)
    expect(await a.open()).toEqual([z.id])
    expect(await b.open()).toEqual([z.id])
  })

  it('un archivo antiguo no revierte lo que ya cambió en la versión nueva', async () => {
    const { a, b, cloud } = twoPcs()
    const p = makePatient()
    const c = makeConsultation(p.id)
    const f = makePhoto(c.id)
    await v23(cloud, [a], p, c, [f])
    await a.pass(true)
    await togglePhoto(a.store, f, [f])
    await saveReport(a.store, c, 'Nuevo')
    await a.push()
    await b.pass(true) // ve a la vez la ficha nueva y el consulta.json antiguo
    await settle([a, b], true)
    for (const x of [a, b]) {
      expect((await x.local.getConsultation(c.id))?.report).toBe('Nuevo')
      expect((await x.local.listPhotos(c.id))[0].selected).toBe(false)
    }
  })
})

/** Generador con semilla: si falla, el número de semilla reproduce el caso. */
function random(seed: number) {
  let s = seed
  return (n: number) => {
    s = (Math.imul(s, 1103515245) + 12345) & 0x7fffffff
    return Math.floor((s / 0x7fffffff) * n) % n
  }
}

describe('uso al azar en tres PCs con fallas de red (#95)', () => {
  it('siempre terminan con las mismas consultas, textos y fotos', async () => {
    for (let seed = 1; seed <= 150; seed++) {
      const rnd = random(seed)
      const cloud = new MemoryCloud()
      const pcs = [pc(cloud), pc(cloud, 7 * 60_000), pc(cloud, -7 * 60_000)]
      const finished = new Set<string>()
      const discarded = new Set<string>()
      const taken: Photo[] = []
      for (let i = 0; i < 60; i++) {
        const x = pcs[rnd(3)]
        const all = await x.local.listOpenConsultations()
        const trashed = all.filter(isDiscarded)
        if (trashed.length && !rnd(8)) {
          await restoreConsultation(x.store, trashed[rnd(trashed.length)].id)
          continue
        }
        const open = all.filter((o) => !isDiscarded(o))
        const c = open[rnd(open.length || 1)]
        const op = rnd(12)
        if (op === 0 || !c) {
          const p = makePatient({ runBody: 20_000_000 + rnd(4) })
          const mine = (await x.local.findPatientByRun(p.runBody)) ?? p
          if (mine === p) await x.store.savePatient(p)
          await x.store.saveConsultation(makeConsultation(mine.id))
        } else if (op <= 2) await saveReport(x.store, c, `texto ${seed}-${i}`)
        else if (op <= 4) {
          const f = makePhoto(c.id)
          await x.store.addPhoto(f, fakeImage(f.id))
          taken.push(f)
        } else if (op === 5) {
          const photos = await x.local.listPhotos(c.id)
          if (photos.length) await togglePhoto(x.store, photos[rnd(photos.length)], photos)
        } else if (op === 6) {
          await queueReportPdf(x.sync, c.id, pdf())
          await finishConsultation(x.store, c)
          finished.add(c.id)
        } else if (op === 7) {
          await discardConsultation(x.store, c.id)
          discarded.add(c.id)
        } else {
          // Una pasada, a veces con la red cayéndose a la mitad.
          let left = rnd(3) ? Infinity : rnd(25)
          x.cloud.fail = undefined
          const methods = ['putAppFile', 'putFile', 'readFile', 'deleteAppFile', 'listFiles'] as const
          const undo = methods.map((m) => {
            const original = x.cloud[m]
            x.cloud[m] = ((...args: never[]) => {
              if (left-- <= 0) return Promise.reject(new Error('Sin red'))
              return (original as (...a: never[]) => unknown).apply(x.cloud, args)
            }) as never
            return () => void (x.cloud[m] = original as never)
          })
          await x.pass(rnd(4) === 0).catch(() => {})
          undo.forEach((f) => f())
        }
      }
      await settle(pcs, true, 6)
      const views = []
      for (const x of pcs) {
        const rows = []
        for (const p of await x.local.listPatients())
          for (const c of await x.local.listConsultations(p.id)) {
            const photos = (await x.local.listPhotos(c.id)).filter((f) => !isFinished(c) || f.selected)
            expect(hasUnseenPhotos(c, photos), `foto que nadie vio, semilla ${seed}`).toBe(false)
            rows.push([
              c.id,
              c.report,
              c.finishedAt,
              isDiscarded(c),
              p.runBody,
              photos.map((f) => [f.id, f.selected, f.order]),
            ])
          }
        views.push(JSON.stringify(rows.sort((r, s) => String(r[0]).localeCompare(String(s[0])))))
        expect(await x.sync.list(), `bandeja, semilla ${seed}`).toEqual([])
        const here = new Set(rows.map((r) => r[0]))
        for (const id of finished) expect(here.has(id), `terminada, semilla ${seed}`).toBe(true)
        for (const id of discarded) expect(here.has(id), `descartada, semilla ${seed}`).toBe(true)
      }
      // Ninguna foto sin terminar se pierde, tampoco en la papelera, y en todos los PCs está su imagen.
      for (const f of taken) {
        if (finished.has(f.consultationId)) continue
        for (const x of pcs)
          expect(await (await x.local.getPhotoImage(f.id))?.text(), `foto, semilla ${seed}`).toBe(f.id)
      }
      // Toda terminada tiene su PDF a la vista.
      for (const id of finished) {
        const record = JSON.parse(cloud.appFiles.get(`terminada-${id}.json`)!)
        expect(cloud.files.has(record.visible.pdfId), `PDF, semilla ${seed}`).toBe(true)
        for (const f of record.photos) expect(cloud.files.has(record.visible.photoIds[f.id])).toBe(true)
      }
      expect(views[1], `semilla ${seed}`).toBe(views[0])
      expect(views[2], `semilla ${seed}`).toBe(views[0])
      // En lo oculto no queda nada de consultas cerradas, salvo fotos que nadie eligió ni descartó.
      const names = [...cloud.appFiles.keys()]
      for (const id of finished)
        expect(names, `temporal, semilla ${seed}`).not.toContain(`abierta-${id}.json`)
    }
  }, 60_000)
})
