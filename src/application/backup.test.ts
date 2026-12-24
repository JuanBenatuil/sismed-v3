import { EMPTY_LETTERHEAD } from '../domain/letterhead'
import { describe, expect, it } from 'vitest'
import { MemoryCloud } from '../adapters/memory/MemoryCloud'
import { MemoryStorage } from '../adapters/memory/MemoryStorage'
import { MemorySyncState } from '../adapters/memory/MemorySyncState'
import { newProfile } from '../domain/profile'
import { NeedsReconnect } from '../ports/CloudPort'
import type { OutgoingMail as Mail } from '../ports/MailPort'
import { fakeImage, makeConsultation, makePatient, makePhoto, storageContract } from '../test/storageContract'
import { finishConsultation } from './consultations'
import { queueReportMail, queueReportPdf, runBackup, syncProfiles, SyncingStorage } from './backup'

storageContract('SyncingStorage', () => new SyncingStorage(new MemoryStorage(), new MemorySyncState()))

const lh = EMPTY_LETTERHEAD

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
  it('una consulta abierta y sus fotos van a la carpeta oculta, sin nada visible (#95)', async () => {
    const { sync, store, cloud, ctx } = setup()
    const p = makePatient()
    const c = makeConsultation(p.id)
    const photo = makePhoto(c.id)
    await store.savePatient(p)
    await store.saveConsultation(c)
    await store.addPhoto(photo, fakeImage())
    expect(await runBackup(ctx)).toEqual({
      uploaded: 3,
      mailed: 0,
      failed: 0,
      urgentFailed: 0,
      interrupted: false,
      needsReconnect: false,
      retry: false,
    })
    expect(await sync.list()).toEqual([])
    expect(cloud.paths()).toEqual([])
    expect([...cloud.appFiles.keys()].sort()).toEqual([
      `abierta-${c.id}.json`,
      `foto-${c.id}_${photo.id}.jpg`,
      `paciente-${p.id}.json`,
    ])
  })

  it('al terminar quedan visibles el PDF y las fotos elegidas, y se borra lo temporal (#95)', async () => {
    const { sync, store, cloud, ctx } = setup()
    const p = makePatient({ name: 'Paciente Ficticio', runBody: 11111111 })
    const c = makeConsultation(p.id, { profileId: 'p1', date: '2026-12-19', kind: 'Nasofibroscopía' })
    await store.savePatient(p)
    await store.saveConsultation(c)
    const photo = makePhoto(c.id, { takenAt: '2026-12-19T10:00:01.000Z' })
    await store.addPhoto(photo, fakeImage())
    await store.addPhoto(makePhoto(c.id, { selected: false }), fakeImage())
    await runBackup(ctx)
    await queueReportPdf(sync, c.id, new Blob(['%PDF'], { type: 'application/pdf' }))
    await finishConsultation(store, c)
    await runBackup(ctx)
    expect(await sync.list()).toEqual([])
    const folder = 'SisMed/Dra Ficticia/Paciente Ficticio 11.111.111-1/2026-12-19 Nasofibroscopía'
    expect(cloud.paths()).toEqual([
      `${folder}/foto 2026-12-19-10-00-01 ${photo.id.slice(0, 6)}.jpg`,
      `${folder}/informe.pdf`,
    ])
    expect([...cloud.appFiles.keys()].sort()).toEqual([`paciente-${p.id}.json`, `terminada-${c.id}.json`])
  })

  it('no borra lo temporal hasta que el PDF está en la nube (#95)', async () => {
    const { sync, store, cloud, ctx } = setup()
    const p = makePatient()
    const c = makeConsultation(p.id)
    await store.savePatient(p)
    await store.saveConsultation(c)
    await store.addPhoto(makePhoto(c.id), fakeImage())
    await runBackup(ctx)
    const temporal = () => [...cloud.appFiles.keys()].filter((n) => /^(abierta|foto)-/.test(n)).length
    // Terminada sin que el PDF alcanzara a generarse.
    await finishConsultation(store, c)
    await runBackup(ctx)
    expect(temporal()).toBe(2)
    // El PDF está en la bandeja, pero Drive falla.
    await queueReportPdf(sync, c.id, new Blob(['%PDF'], { type: 'application/pdf' }))
    const put = cloud.putFile.bind(cloud)
    cloud.putFile = async () => {
      throw new Error('Drive respondió 500')
    }
    await runBackup(ctx)
    expect(temporal()).toBe(2)
    cloud.putFile = put
    await runBackup(ctx)
    await runBackup(ctx)
    expect(temporal()).toBe(0)
    expect(cloud.paths().some((x) => x.endsWith('/informe.pdf'))).toBe(true)
  })

  it('si la carpeta recordada está en la papelera, crea otra (#95)', async () => {
    const { sync, store, cloud, ctx } = setup()
    const p = makePatient()
    const c = makeConsultation(p.id)
    await store.savePatient(p)
    await store.saveConsultation(c)
    const pdf = () => queueReportPdf(sync, c.id, new Blob(['%PDF'], { type: 'application/pdf' }))
    await pdf()
    await runBackup(ctx)
    await cloud.trashFile([...cloud.folders.values()].at(-1)!)
    expect(cloud.paths()).toEqual([])
    await pdf()
    await runBackup(ctx)
    expect(cloud.paths()).toHaveLength(1)
  })

  it('al volver a subir reemplaza los archivos en vez de duplicarlos', async () => {
    const { store, cloud, ctx } = setup()
    const p = makePatient()
    const c = makeConsultation(p.id)
    await store.savePatient(p)
    await store.saveConsultation(c)
    await runBackup(ctx)
    await store.saveConsultation({ ...c, report: 'Mucosa normal.' })
    await runBackup(ctx)
    expect(cloud.hidden.size).toBe(2)
    expect(JSON.parse(cloud.appFiles.get(`abierta-${c.id}.json`)!).consultation.report).toBe('Mucosa normal.')
  })

  it('cambiar la selección de una foto vuelve a subir la ficha, no la foto', async () => {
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
    expect(await runBackup(ctx)).toEqual({
      uploaded: 0,
      mailed: 0,
      failed: 0,
      urgentFailed: 0,
      interrupted: false,
      needsReconnect: true,
      retry: false,
    })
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
    expect(r).toMatchObject({ uploaded: 1, mailed: 0, failed: 1, needsReconnect: false, retry: false })
    const [left] = await sync.list()
    expect(left).toMatchObject({ kind: 'consultation', attempts: 1 })
  })
})

describe('correo al paciente', () => {
  const mail = { to: 'paciente@ejemplo.cl', subject: 'Informe', text: 'Adjunto.', fileName: 'informe.pdf' }

  async function withMail(send: (m: Mail) => Promise<{ threadId?: string } | void>) {
    const s = setup()
    const p = makePatient()
    const c = makeConsultation(p.id)
    await s.store.savePatient(p)
    await s.store.saveConsultation(c)
    await runBackup(s.ctx)
    await queueReportMail(s.sync, c.id, new Blob(['%PDF']), mail)
    return { ...s, c, ctx: { ...s.ctx, mail: { send } } }
  }

  it('dos pasadas al mismo tiempo (dos pestañas) envían el correo una sola vez', async () => {
    const sent: Mail[] = []
    const { ctx, store, c } = await withMail(async (m) => {
      await new Promise((r) => setTimeout(r, 5))
      sent.push(m)
    })
    await Promise.all([runBackup(ctx), runBackup(ctx), runBackup(ctx)])
    await runBackup(ctx)
    expect(sent).toHaveLength(1)
    expect((await store.getConsultation(c.id))?.sentTo).toBe(mail.to)
  })

  it('recuerda la conversación de cada envío y al reenviar olvida lo que se sabía (#125)', async () => {
    let n = 0
    const { ctx, store, sync, c } = await withMail(async () => ({ threadId: `t${++n}` }))
    await runBackup(ctx)
    const first = (await store.getConsultation(c.id))!
    expect(first.mailThreads).toEqual(['t1'])
    await store.saveConsultation({ ...first, delivery: { state: 'rebotada', at: first.sentAt! } })
    await new Promise((r) => setTimeout(r, 5))
    await queueReportMail(sync, c.id, new Blob(['%PDF']), mail)
    await runBackup(ctx)
    const again = (await store.getConsultation(c.id))!
    expect(again.mailThreads).toEqual(['t1', 't2'])
    expect(again.delivery).toBeUndefined()
  })

  it('si el envío falla, el correo queda en la bandeja para reintentar', async () => {
    const { ctx, sync } = await withMail(async () => {
      throw new Error('Sin red')
    })
    const r = await runBackup(ctx)
    expect(r.failed).toBe(1)
    const [item] = await sync.list()
    expect(item).toMatchObject({ kind: 'mail', error: 'Sin red', mail })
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
