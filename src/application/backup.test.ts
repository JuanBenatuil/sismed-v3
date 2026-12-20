import { describe, expect, it } from 'vitest'
import { MemoryCloud } from '../adapters/memory/MemoryCloud'
import { MemoryStorage } from '../adapters/memory/MemoryStorage'
import { MemorySyncState } from '../adapters/memory/MemorySyncState'
import { newProfile } from '../domain/profile'
import { NeedsReconnect } from '../ports/CloudPort'
import { fakeImage, makeConsultation, makePatient, makePhoto, storageContract } from '../test/storageContract'
import { queueReportPdf, runBackup, syncProfiles, SyncingStorage } from './backup'

storageContract('SyncingStorage', () => new SyncingStorage(new MemoryStorage(), new MemorySyncState()))

const lh = { name: '', specialty: '', contact: '' }

function setup() {
  const sync = new MemorySyncState()
  const store = new SyncingStorage(new MemoryStorage(), sync)
  const cloud = new MemoryCloud()
  const ctx = {
    store,
    sync,
    cloud,
    profileName: (id?: string) => (id === 'p1' ? 'Dra Ficticia' : 'Sin perfil'),
  }
  return { sync, store, cloud, ctx }
}

describe('respaldo en la nube', () => {
  it('sube la consulta, sus fotos y el PDF a la carpeta del perfil y del paciente', async () => {
    const { sync, store, cloud, ctx } = setup()
    const p = makePatient({ name: 'Paciente Ficticio', runBody: 11111111 })
    const c = makeConsultation(p.id, { profileId: 'p1', date: '2026-12-19', kind: 'Nasofibroscopía' })
    await store.savePatient(p)
    await store.saveConsultation(c)
    const photo = makePhoto(c.id, { takenAt: '2026-12-19T10:00:01.000Z' })
    await store.addPhoto(photo, fakeImage())
    await queueReportPdf(sync, c.id, new Blob(['%PDF'], { type: 'application/pdf' }))

    const r = await runBackup(ctx)
    expect(r).toEqual({ uploaded: 4, failed: 0, needsReconnect: false })
    expect(await sync.list()).toEqual([])
    const folder = 'SisMed/Dra Ficticia/Paciente Ficticio 11.111.111-1/2026-12-19 Nasofibroscopía'
    expect(cloud.paths()).toEqual([
      `${folder}/consulta.json`,
      `${folder}/foto 2026-12-19-10-00-01 ${photo.id.slice(0, 6)}.jpg`,
      `${folder}/informe.pdf`,
    ])
    expect(JSON.parse(cloud.appFiles.get(`paciente-${p.id}.json`)!).name).toBe('Paciente Ficticio')
  })

  it('al volver a subir reemplaza los archivos en vez de duplicarlos', async () => {
    const { store, cloud, ctx } = setup()
    const p = makePatient()
    const c = makeConsultation(p.id)
    await store.savePatient(p)
    await store.saveConsultation(c)
    await runBackup(ctx)
    await store.saveConsultation({ ...c, report: 'Mucosa normal.' })
    await store.savePatient({ ...p, name: 'Otro Nombre' })
    await runBackup(ctx)
    expect(cloud.files.size).toBe(1)
    const [file] = cloud.files.values()
    expect(JSON.parse(await file.content.text()).consultation.report).toBe('Mucosa normal.')
    // La carpeta se recuerda: cambiar el nombre del paciente no crea otra.
    expect(cloud.paths()[0]).toContain(p.name)
  })

  it('cambiar la selección de una foto vuelve a subir consulta.json, no la foto', async () => {
    const { sync, store, ctx } = setup()
    const p = makePatient()
    const c = makeConsultation(p.id)
    const photo = makePhoto(c.id)
    await store.savePatient(p)
    await store.saveConsultation(c)
    await store.addPhoto(photo, fakeImage())
    await runBackup(ctx)
    await store.updatePhoto({ ...photo, selected: false })
    expect((await sync.list()).map((i) => i.key)).toEqual([`consultation:${c.id}`])
  })

  it('si el token venció se detiene y no pierde nada', async () => {
    const { sync, store, cloud, ctx } = setup()
    await store.savePatient(makePatient())
    cloud.fail = () => new NeedsReconnect()
    expect(await runBackup(ctx)).toEqual({ uploaded: 0, failed: 0, needsReconnect: true })
    expect(await sync.list()).toHaveLength(1)
    cloud.fail = undefined
    expect((await runBackup(ctx)).uploaded).toBe(1)
  })

  it('un error en un elemento no frena a los demás', async () => {
    const { sync, store, ctx } = setup()
    // Consulta sin paciente en el equipo: falla, pero el paciente siguiente sube.
    await store.saveConsultation(makeConsultation('no-existe'))
    await store.savePatient(makePatient())
    const r = await runBackup(ctx)
    expect(r).toEqual({ uploaded: 1, failed: 1, needsReconnect: false })
    const [left] = await sync.list()
    expect(left).toMatchObject({ kind: 'consultation', attempts: 1 })
  })
})

describe('perfiles en la nube', () => {
  it('une los perfiles de este equipo con los de la nube', async () => {
    const cloud = new MemoryCloud()
    const a = newProfile('Dra. Uno', lh, new Date('2026-12-01'))
    const b = newProfile('Dr. Dos', lh, new Date('2026-12-02'))
    await syncProfiles(cloud, [a])
    const merged = await syncProfiles(cloud, [b])
    expect(merged.map((p) => p.name)).toEqual(['Dra. Uno', 'Dr. Dos'])
    expect(JSON.parse(cloud.appFiles.get('perfiles.json')!).profiles).toHaveLength(2)
  })

  it('gana la versión más nueva de un perfil', async () => {
    const cloud = new MemoryCloud()
    const a = newProfile('Dra. Uno', lh, new Date('2026-12-01'))
    await syncProfiles(cloud, [{ ...a, name: 'Dra. Uno Editada', updatedAt: '2026-12-10T00:00:00.000Z' }])
    const merged = await syncProfiles(cloud, [a])
    expect(merged[0].name).toBe('Dra. Uno Editada')
  })
})
