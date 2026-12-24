import { describe, expect, it } from 'vitest'
import { MemoryCloud } from '../adapters/memory/MemoryCloud'
import { MemoryStorage } from '../adapters/memory/MemoryStorage'
import { MemorySyncState } from '../adapters/memory/MemorySyncState'
import { fakeImage, makeConsultation, makePatient, makePhoto } from '../test/storageContract'
import { runBackup, SyncingStorage } from './backup'
import { finishConsultation } from './consultations'
import { runPull } from './pull'

/** Un PC: base local, bandeja de salida y la nube compartida. */
function pc(cloud: MemoryCloud) {
  const local = new MemoryStorage()
  const sync = new MemorySyncState()
  const store = new SyncingStorage(local, sync)
  const ctx = { local, sync, cloud, store, profileName: () => 'Dra Ficticia' }
  return {
    local,
    sync,
    store,
    push: () => runBackup(ctx),
    pull: () => runPull(ctx),
  }
}

function twoPcs() {
  const cloud = new MemoryCloud()
  const other = new MemoryCloud()
  cloud.shareWith(other)
  return { a: pc(cloud), b: pc(other), cloud }
}

describe('traer de otro PC', () => {
  it('trae pacientes, consultas y fotos hechas en otro PC', async () => {
    const { a, b } = twoPcs()
    const p = makePatient({ name: 'Paciente Ficticio' })
    const c = makeConsultation(p.id, { report: 'Mucosa normal.' })
    const photo = makePhoto(c.id)
    await a.store.savePatient(p)
    await a.store.saveConsultation(c)
    await a.store.addPhoto(photo, fakeImage('foto-a'))
    await a.push()

    const r = await b.pull()
    expect(r).toMatchObject({ patients: 1, consultations: 1, conflicts: 0 })
    expect(await b.local.getPatient(p.id)).toEqual(p)
    expect((await b.local.getConsultation(c.id))?.report).toBe('Mucosa normal.')
    expect(await (await b.local.getPhotoImage(photo.id))!.text()).toBe('foto-a')
    expect(await b.sync.list()).toEqual([]) // lo traído no vuelve a subirse

    // Una segunda pasada no trae nada de nuevo.
    expect(await b.pull()).toMatchObject({ patients: 0, consultations: 0 })
  })

  it('fotos tomadas en los dos PCs en la misma consulta quedan en ambos, aunque haya conflicto (#75)', async () => {
    const { a, b } = twoPcs()
    const p = makePatient()
    const c = makeConsultation(p.id, { updatedAt: '2026-12-20T10:00:00.000Z' })
    await a.store.savePatient(p)
    await a.store.saveConsultation(c)
    await a.push()
    await b.pull()
    // A toma fotos (sin elegirlas aún); B, a la vez, cambia el motivo y toma otra foto.
    const fa = makePhoto(c.id, { selected: false })
    await a.store.addPhoto(fa, fakeImage('foto-a'))
    await a.push()
    const fb = makePhoto(c.id, { selected: false })
    await b.store.addPhoto(fb, fakeImage('foto-b'))
    await b.store.saveConsultation({ ...c, reason: 'Control', updatedAt: '2026-12-20T10:05:00.000Z' })

    await b.pull()
    await b.push()
    await a.pull()
    await a.push()
    await b.pull()

    for (const pcX of [a, b]) {
      const ids = (await pcX.local.listPhotos(c.id)).map((x) => x.id).sort()
      expect(ids).toEqual([fa.id, fb.id].sort())
    }
    expect(await (await b.local.getPhotoImage(fa.id))!.text()).toBe('foto-a')
    expect(await (await a.local.getPhotoImage(fb.id))!.text()).toBe('foto-b')
    expect((await a.local.getConsultation(c.id))?.reason).toBe('Control')
  })

  it('al terminar, las fotos no elegidas se borran en los dos PCs y en la nube (#82)', async () => {
    const { a, b, cloud } = twoPcs()
    const p = makePatient()
    const c = makeConsultation(p.id, { updatedAt: '2026-12-20T10:00:00.000Z' })
    await a.store.savePatient(p)
    await a.store.saveConsultation(c)
    const keep = makePhoto(c.id, { selected: true })
    const drop = makePhoto(c.id, { selected: false })
    await a.store.addPhoto(keep, fakeImage('va'))
    await a.store.addPhoto(drop, fakeImage('no-va'))
    await a.push()
    await b.pull()
    expect(await b.local.listPhotos(c.id)).toHaveLength(2)

    await finishConsultation(a.store, (await a.local.getConsultation(c.id))!)
    await a.push()
    const names = [...cloud.files.values()].map((f) => f.name)
    expect(names.filter((n) => n.startsWith('foto'))).toHaveLength(1) // la elegida, visible

    await b.pull()
    expect((await b.local.listPhotos(c.id)).map((x) => x.id)).toEqual([keep.id])
    expect(await b.local.getPhotoImage(drop.id)).toBeUndefined()
    expect((await b.local.getConsultation(c.id))?.finishedAt).toBeTruthy()
    // B no la vuelve a subir con la foto borrada.
    expect(await b.sync.list()).toEqual([])
  })

  it('una consulta borrada para siempre sale de la nube y de los dos PCs (#85, #127)', async () => {
    const { a, b, cloud } = twoPcs()
    const p = makePatient()
    const c = makeConsultation(p.id)
    const otra = makeConsultation(p.id)
    await a.store.savePatient(p)
    await a.store.saveConsultation(c)
    await a.store.saveConsultation(otra)
    await a.store.addPhoto(makePhoto(c.id), fakeImage('foto'))
    await a.push()
    await b.pull()
    expect(await b.local.getConsultation(c.id)).toBeTruthy()

    // También en B estaba en la papelera, con un cambio sin subir: igual se borra y no vuelve a subir.
    await b.store.saveConsultation({ ...c, reason: 'Cambio en B', discardedAt: c.updatedAt })
    await a.store.deleteConsultation(c.id)
    expect(await a.local.getConsultation(c.id)).toBeUndefined()
    await a.push()
    expect([...cloud.appFiles.keys()].sort()).toEqual([
      `abierta-${otra.id}.json`,
      `descartada-${c.id}.json`,
      `paciente-${p.id}.json`,
    ])

    await b.pull()
    expect(await b.local.getConsultation(c.id)).toBeUndefined()
    expect(await b.local.listPhotos(c.id)).toEqual([])
    expect(await b.local.getConsultation(otra.id)).toBeTruthy()
    expect(await b.local.getPatient(p.id)).toBeTruthy()
    expect(await b.sync.list()).toEqual([])
    await b.push()
    expect(await a.pull()).toMatchObject({ consultations: 0 })
    expect(await a.local.getConsultation(c.id)).toBeUndefined()
  })

  it('descartar antes de que suba no deja nada en la nube (#85)', async () => {
    const { a, cloud } = twoPcs()
    const p = makePatient()
    const c = makeConsultation(p.id)
    await a.store.savePatient(p)
    await a.store.saveConsultation(c)
    await a.store.addPhoto(makePhoto(c.id), fakeImage('foto'))
    await a.store.deleteConsultation(c.id)
    expect(await a.push()).toMatchObject({ failed: 0 })
    expect(cloud.files.size).toBe(0)
  })

  it('una consulta terminada le gana a cambios sin terminar del otro PC (#82)', async () => {
    const { a, b } = twoPcs()
    const p = makePatient()
    const c = makeConsultation(p.id, { updatedAt: '2026-12-20T10:00:00.000Z' })
    await a.store.savePatient(p)
    await a.store.saveConsultation(c)
    await a.push()
    await b.pull()
    // B agrega una foto sin elegir y edita después de que A terminó.
    await finishConsultation(a.store, (await a.local.getConsultation(c.id))!)
    await a.push()
    const fb = makePhoto(c.id, { selected: false })
    await b.store.addPhoto(fb, fakeImage('foto-b'))
    await b.store.saveConsultation({ ...c, reason: 'Tarde', updatedAt: '2099-01-01T00:00:00.000Z' })
    await b.pull()
    await b.push()
    await a.pull()
    for (const pcX of [a, b]) {
      expect((await pcX.local.getConsultation(c.id))?.finishedAt).toBeTruthy()
    }
    expect(await a.local.listPhotos(c.id)).toEqual([])
  })

  it('si gana la versión de la nube, las fotos de este PC igual se suben (#75)', async () => {
    const { a, b } = twoPcs()
    const p = makePatient()
    const c = makeConsultation(p.id, { updatedAt: '2026-12-20T10:00:00.000Z' })
    await a.store.savePatient(p)
    await a.store.saveConsultation(c)
    await a.push()
    await b.pull()
    const fb = makePhoto(c.id, { selected: false })
    await b.store.addPhoto(fb, fakeImage('foto-b'))
    await a.store.saveConsultation({ ...c, reason: 'Desde A', updatedAt: '2026-12-20T10:09:00.000Z' })
    await a.push()

    await b.pull()
    await b.push()
    await a.pull()
    expect((await a.local.listPhotos(c.id)).map((x) => x.id)).toEqual([fb.id])
    expect((await b.local.getConsultation(c.id))?.reason).toBe('Desde A')
  })

  it('las fotos van llegando al otro PC a medida que suben (#75)', async () => {
    const { a, b, cloud } = twoPcs()
    const p = makePatient()
    const c = makeConsultation(p.id)
    await a.store.savePatient(p)
    await a.store.saveConsultation(c)
    const fotos = [makePhoto(c.id), makePhoto(c.id), makePhoto(c.id)]
    for (const f of fotos) {
      await new Promise((r) => setTimeout(r, 3)) // capturas en momentos distintos
      await a.store.addPhoto(f, fakeImage(f.id))
    }
    // La red es lenta: en esta pasada solo alcanza a subir una foto.
    const put = cloud.putAppFile.bind(cloud)
    let fotosSubidas = 0
    const orden: string[] = []
    cloud.putAppFile = async (name, content, existing) => {
      orden.push(name)
      if (name.startsWith('foto') && ++fotosSubidas > 1) throw new Error('lento')
      return put(name, content, existing)
    }
    await a.push()
    // La ficha sube antes que las fotos: el otro PC sabe enseguida qué viene y trae la que hay.
    expect(orden.findIndex((n) => n.startsWith('abierta-'))).toBeLessThan(
      orden.findIndex((n) => n.startsWith('foto-')),
    )
    const r = await b.pull()
    expect(r.incomplete).toBe(true)
    expect(await b.local.listPhotos(c.id)).toHaveLength(1)

    cloud.putAppFile = put
    await a.push()
    await b.pull()
    expect(await b.local.listPhotos(c.id)).toHaveLength(3)
  })

  it('al editar en el otro PC sube al mismo archivo, sin duplicar', async () => {
    const { a, b, cloud } = twoPcs()
    const p = makePatient()
    const c = makeConsultation(p.id)
    await a.store.savePatient(p)
    await a.store.saveConsultation(c)
    await a.push()
    await b.pull()
    await b.store.saveConsultation({
      ...c,
      report: 'Desde B',
      updatedAt: new Date(Date.now() + 1000).toISOString(),
    })
    await b.push()
    expect([...cloud.appFiles.keys()].filter((x) => x.startsWith('abierta-'))).toHaveLength(1)
    await a.pull()
    expect((await a.local.getConsultation(c.id))?.report).toBe('Desde B')
  })

  it('si cambió en los dos PCs gana la más nueva y la otra queda como copia', async () => {
    const { a, b, cloud } = twoPcs()
    const p = makePatient()
    const c = makeConsultation(p.id, { updatedAt: '2026-12-20T10:00:00.000Z' })
    await a.store.savePatient(p)
    await a.store.saveConsultation(c)
    await a.push()
    await b.pull()

    // A edita y sube; B edita después, sin red, y aún no sube.
    await a.store.saveConsultation({ ...c, report: 'Versión A', updatedAt: '2026-12-20T11:00:00.000Z' })
    await a.push()
    await b.store.saveConsultation({ ...c, report: 'Versión B', updatedAt: '2026-12-20T12:00:00.000Z' })

    const r = await b.pull()
    expect(r.conflicts).toBe(1)
    expect((await b.local.getConsultation(c.id))?.report).toBe('Versión B')
    const copy = cloud.paths().find((x) => x.includes('copia de otro equipo'))
    expect(copy).toBeTruthy()
    await b.push()
    await a.pull()
    expect((await a.local.getConsultation(c.id))?.report).toBe('Versión B')
  })

  it('si la versión de la nube es más nueva, la de este PC queda como copia', async () => {
    const { a, b, cloud } = twoPcs()
    const p = makePatient()
    const c = makeConsultation(p.id, { updatedAt: '2026-12-20T10:00:00.000Z' })
    await a.store.savePatient(p)
    await a.store.saveConsultation(c)
    await a.push()
    await b.pull()
    await b.store.saveConsultation({ ...c, report: 'Versión B', updatedAt: '2026-12-20T11:00:00.000Z' })
    await a.store.saveConsultation({ ...c, report: 'Versión A', updatedAt: '2026-12-20T12:00:00.000Z' })
    await a.push()

    await b.pull()
    expect((await b.local.getConsultation(c.id))?.report).toBe('Versión A')
    expect(cloud.paths().some((x) => x.includes('copia de este equipo'))).toBe(true)
    expect((await b.sync.list()).map((i) => i.key)).not.toContain(`consultation:${c.id}`)
  })

  it('no duplica un RUN registrado en los dos PCs: avisa y deja el local', async () => {
    const { a, b } = twoPcs()
    await a.store.savePatient(makePatient({ runBody: 12345678, name: 'Ficticio A' }))
    await a.push()
    await b.local.savePatient(makePatient({ runBody: 12345678, name: 'Ficticio B' }))
    const r = await b.pull()
    expect(r.warnings[0]).toMatch(/mismo RUN/)
    expect((await b.local.findPatientByRun(12345678))?.name).toBe('Ficticio B')
  })
})

describe('archivos ajenos', () => {
  it('ignora consulta.json con otro formato (como los de la prueba de concepto) sin avisar', async () => {
    const { a, cloud } = twoPcs()
    const folder = await cloud.ensureFolder(['SisMed', 'Perfil PoC', '2026-12', 'Ficticio 1-9'])
    await cloud.putFile(
      folder,
      'consulta.json',
      new Blob([JSON.stringify({ paciente: 'Ficticio', informe: 'x' })]),
    )
    const r = await a.pull()
    expect(r).toMatchObject({ consultations: 0, warnings: [] })
    expect(r.incomplete).toBeFalsy()
  })
})
