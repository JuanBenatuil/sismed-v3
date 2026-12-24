import { isDiscarded, type Consultation, type Photo } from '../domain/consultation'
import type { Patient } from '../domain/patient'
import { mergeProfiles, parseProfiles, type Profile } from '../domain/profile'
import { formatRun } from '../domain/run'
import { CloudUnavailable, NeedsReconnect, type CloudPort } from '../ports/CloudPort'
import type { MailPort } from '../ports/MailPort'
import type { StoragePort } from '../ports/StoragePort'
import type { OutboxItem, SyncStatePort } from '../ports/SyncStatePort'
import {
  discardFile,
  DONE,
  doneFile,
  hiddenPhotoFile,
  idIn,
  isSettled,
  OPEN,
  openFile,
  PATIENT,
  PHOTO,
  photoIdsIn,
  readBase,
  remember,
  visiblePhotoFile,
  writeBase,
  type ConsultationRecord,
  type VisibleFiles,
} from './cloudRecords'
import { inOrder, stampAfter } from './consultations'

/**
 * Envuelve el almacenamiento local: guarda primero en el equipo y deja cada cambio en la
 * bandeja de salida para subirlo después (ADR 0004). Lecturas: directo al local.
 */
export class SyncingStorage implements StoragePort {
  private local: StoragePort
  private sync: SyncStatePort
  private onChange: () => void

  constructor(local: StoragePort, sync: SyncStatePort, onChange: () => void = () => {}) {
    this.local = local
    this.sync = sync
    this.onChange = onChange
  }

  private async mark(kind: OutboxItem['kind'], id: string, consultationId?: string) {
    const at = new Date().toISOString()
    await this.sync.enqueue({
      key: `${kind}:${id}`,
      kind,
      id,
      at,
      ...(consultationId ? { consultationId } : {}),
    })
    this.onChange()
  }

  async savePatient(p: Patient) {
    await this.local.savePatient(p)
    await this.mark('patient', p.id)
  }
  getPatient(id: string) {
    return this.local.getPatient(id)
  }
  findPatientByRun(runBody: number, profileId?: string) {
    return this.local.findPatientByRun(runBody, profileId)
  }
  listPatients(profileId?: string) {
    return this.local.listPatients(profileId)
  }
  async saveConsultation(c: Consultation) {
    await this.local.saveConsultation(c)
    if (isDiscarded(c)) await this.dropReport(c.id)
    await this.mark('consultation', c.id)
  }
  getConsultation(id: string) {
    return this.local.getConsultation(id)
  }
  listConsultations(patientId: string) {
    return this.local.listConsultations(patientId)
  }
  listFinishedConsultations() {
    return this.local.listFinishedConsultations()
  }
  listSentConsultations(since: string) {
    return this.local.listSentConsultations(since)
  }
  listOpenConsultations() {
    return this.local.listOpenConsultations()
  }
  async addPhoto(photo: Photo, image: Blob) {
    await this.local.addPhoto(photo, image)
    await this.mark('photo', photo.id, photo.consultationId)
    await this.mark('consultation', photo.consultationId)
  }
  async updatePhoto(photo: Photo) {
    await this.local.updatePhoto(photo)
    // La selección, el orden y el rótulo van en la ficha de la consulta.
    await this.mark('consultation', photo.consultationId)
  }
  listPhotos(consultationId: string) {
    return this.local.listPhotos(consultationId)
  }
  getPhotoImage(photoId: string) {
    return this.local.getPhotoImage(photoId)
  }
  async deletePhoto(photoId: string) {
    await this.local.deletePhoto(photoId)
    await this.markTrash(photoId)
  }
  /**
   * Solo para fotos en la carpeta visible (de antes de ADR 0016): van a la papelera de Drive.
   * Se anota el archivo de ahora: si después llega de otro PC una terminada que sí eligió esa foto,
   * la suya no se toca. Las ocultas se borran al confirmar la terminada o la marca de descarte.
   */
  private async markTrash(photoId: string) {
    const fileId = await this.sync.getRemoteId(`file:photo:${photoId}`)
    if (!fileId) return
    const at = new Date().toISOString()
    await this.sync.enqueue({ key: `trash:${photoId}`, kind: 'trash', id: photoId, at, fileId })
    this.onChange()
  }
  /**
   * En la papelera (#127): su correo pendiente no sale y su PDF deja de verse en Drive. Las fotos siguen
   * subiendo. Al recuperarla, el PDF se genera de nuevo en Envío.
   */
  private async dropReport(id: string) {
    for (const i of await this.sync.list())
      if (i.key === `pdf:${id}` || i.key === `mail:${id}`) await this.sync.done(i.key, i.at)
    const fileId = await this.sync.getRemoteId(`file:pdf:${id}`)
    const at = new Date().toISOString()
    if (fileId) await this.sync.enqueue({ key: `trash:pdf:${id}`, kind: 'trash', id, at, fileId })
  }
  /**
   * Borra una consulta para siempre: se quita del equipo, lo que faltaba subir de ella ya no sube, y en la
   * nube queda una marca permanente para que ningún PC la conserve ni la reviva. Las descartadas llegan
   * aquí solo al cumplir su plazo en la papelera (#127).
   */
  async deleteConsultation(id: string) {
    const photos = await this.local.listPhotos(id)
    await this.local.deleteConsultation(id)
    await dropPending(this.sync, id)
    // Cada foto que ya subió va a la papelera, igual que al borrar una foto (#82).
    for (const p of photos) await this.markTrash(p.id)
    await this.mark('discard', id)
  }
  async saveReportFile(consultationId: string, pdf: Blob) {
    await this.local.saveReportFile(consultationId, pdf)
    await queueReportPdf(this.sync, consultationId, pdf)
    this.onChange()
  }
  getReportFile(consultationId: string) {
    return this.local.getReportFile(consultationId)
  }
}

/** Saca de la bandeja de salida lo pendiente de una consulta que ya no existe (#85). */
export async function dropPending(sync: SyncStatePort, consultationId: string) {
  for (const i of await sync.list()) {
    const mine =
      i.consultationId === consultationId ||
      (['consultation', 'pdf', 'mail'].includes(i.kind) && i.id === consultationId)
    if (mine) await sync.done(i.key, i.at)
  }
}

/** Deja el PDF del informe en la bandeja de salida (reemplaza al anterior de la misma consulta). */
export async function queueReportPdf(sync: SyncStatePort, consultationId: string, pdf: Blob) {
  // Se descartó y se recuperó (#127): el PDF anterior ya no tiene que ir a la papelera de Drive.
  const trashed = (await sync.list()).find((i) => i.key === `trash:pdf:${consultationId}`)
  if (trashed) await sync.done(trashed.key, trashed.at)
  await sync.enqueue({
    key: `pdf:${consultationId}`,
    kind: 'pdf',
    id: consultationId,
    at: new Date().toISOString(),
    blob: pdf,
  })
}

/** Deja el correo con el informe en la bandeja de salida: se envía apenas haya red y acceso. */
export async function queueReportMail(
  sync: SyncStatePort,
  consultationId: string,
  pdf: Blob,
  mail: NonNullable<OutboxItem['mail']>,
) {
  await sync.enqueue({
    key: `mail:${consultationId}`,
    kind: 'mail',
    id: consultationId,
    at: new Date().toISOString(),
    blob: pdf,
    mail,
  })
}

/** Nombre válido como carpeta en Drive y en Windows. */
export function safeName(s: string) {
  return (
    s
      .replace(/[\\/:*?"<>|]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 100) || 'Sin nombre'
  )
}

export const ROOT_FOLDER = 'SisMed'
export const NO_PROFILE = 'Sin perfil'

/** SisMed/<Perfil>/<Paciente RUN>/<AAAA-MM-DD Tipo> */
export function consultationPath(profileName: string, patient: Patient, c: Consultation) {
  return [
    ROOT_FOLDER,
    safeName(profileName),
    safeName(`${patient.name} ${formatRun(patient.runBody)}`),
    safeName(`${c.date} ${c.kind}`),
  ]
}

/** En Drive, un informe importado conserva el nombre de su archivo original (#62). */
export function reportFileName(c: Consultation) {
  if (!c.imported) return 'informe.pdf'
  const name = safeName(c.imported.fileName.replace(/\.pdf$/i, ''))
  return `${name}.pdf`
}

export type BackupResult = {
  uploaded: number
  /** Correos que salieron: la consulta cambió a "Enviada". */
  mailed: number
  failed: number
  /** De las que fallaron, las que no son de una importación (#133). */
  urgentFailed: number
  /** Se dejó la importación para después: hay algo nuevo que subir o traer antes (#133). */
  interrupted: boolean
  /** El token venció: la subida espera un clic del médico. */
  needsReconnect: boolean
  /** Algo quedó esperando otra pasada (otro PC cambió lo mismo recién, o falta subir el PDF antes). */
  retry: boolean
}

/** No es una falla: el elemento queda en la bandeja y se intenta en la próxima pasada. */
class TryAgain extends Error {}

type Ctx = {
  /** Se llama cada vez que algo terminó de subir, para mostrar cuánto falta (#127). */
  onProgress?: (item: OutboxItem) => void
  /** Entre un grupo de informes importados y otro: ¿hay que parar para atender algo más urgente? (#133) */
  shouldYield?: () => boolean
  store: StoragePort
  sync: SyncStatePort
  cloud: CloudPort
  profileName: (id?: string) => string
  /** Sin correo (cuenta sin permiso o tests), los correos esperan en la bandeja. */
  mail?: MailPort
}

/** Carpeta de la consulta en la nube (la crea si falta). También la usan los adjuntos (#83). */
export async function folderFor(ctx: Ctx, consultationId: string) {
  const c = await ctx.store.getConsultation(consultationId)
  if (!c) throw new Error('La consulta no existe en este equipo')
  const patient = await ctx.store.getPatient(c.patientId)
  if (!patient) throw new Error('El paciente no existe en este equipo')
  const path = consultationPath(ctx.profileName(c.profileId), patient, c)
  // Se recuerda la carpeta de cada consulta: si después cambia el nombre, no se duplica.
  // Pero si está en la papelera, lo que se suba ahí no lo ve nadie: se crea otra (#95).
  const known = await ctx.sync.getRemoteId(`folder:${c.id}`)
  if (known && (await ctx.cloud.fileInfo(known))) return { c, patient, folderId: known }
  let folderId = await ctx.cloud.ensureFolder(path)
  if (!(await ctx.cloud.fileInfo(folderId))) folderId = await ctx.cloud.ensureFolder(path, true)
  await ctx.sync.setRemoteId(`folder:${c.id}`, folderId)
  return { c, patient, folderId }
}

/** Sube un archivo a la carpeta visible; si el anterior está en la papelera, crea otro. */
async function put(ctx: Ctx, folderId: string, name: string, content: Blob, remoteKey: string) {
  const known = await ctx.sync.getRemoteId(remoteKey)
  const existing = known && (await ctx.cloud.fileInfo(known)) ? known : undefined
  const id = await ctx.cloud.putFile(folderId, name, content, existing)
  if (id !== known) await ctx.sync.setRemoteId(remoteKey, id)
}

/** Huella corta de un texto (FNV-1a), para saber si algo cambió sin guardar la copia. */
export function fingerprint(text: string) {
  let h = 0x811c9dc5
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193)
  return (h >>> 0).toString(16)
}

const json = (data: unknown) => new Blob([JSON.stringify(data)], { type: 'application/json' })

/**
 * Guarda la ficha oculta de una consulta. Si otro PC la cambió después de la última vez que este la
 * leyó, no la pisa: primero se trae y se une en la próxima pasada.
 */
async function putRecord(ctx: Ctx, name: string, record: ConsultationRecord, complete = true) {
  const key = `rec:${name}`
  const known = await ctx.sync.getRemoteId(key)
  const now = known ? await ctx.cloud.fileInfo(known) : undefined
  if (known && now && now.modifiedTime !== (await ctx.sync.getRemoteId(`ver:${known}`))) throw new TryAgain()
  const saved = await ctx.cloud.putAppFile(name, json(record), now ? known : undefined)
  await ctx.sync.setRemoteId(key, saved.id)
  await remember(ctx.sync, saved.id, saved.modifiedTime, complete)
  await writeBase(ctx.sync, record.consultation.id, record)
}

/** Fotos que la nube ya lista y que todavía no bajan a este PC: no se pueden perder al subir. */
async function photosOnTheWay(ctx: Ctx, consultationId: string, here: Photo[]) {
  const mine = new Set(here.map((p) => p.id))
  const base = await readBase(ctx.sync, consultationId)
  return { base, photos: (base?.photos ?? []).filter((p) => !mine.has(p.id)) }
}

/**
 * Consulta terminada (o importada): lo definitivo va a la carpeta visible y su ficha liviana a la
 * oculta. Lo temporal se borra solo después de confirmar en la nube que lo definitivo está (#95).
 */
async function uploadSettled(ctx: Ctx, id: string) {
  // Primero el PDF, que va por su cuenta en la bandeja.
  if ((await ctx.sync.list()).some((i) => i.key === `pdf:${id}`)) throw new TryAgain()
  const { c, patient, folderId } = await folderFor(ctx, id)
  const here = await ctx.store.listPhotos(id)
  const coming = await photosOnTheWay(ctx, id, here)
  const photos = [
    ...here.filter((p) => p.selected),
    ...(c.finishedAt && coming.base?.consultation.finishedAt === c.finishedAt ? coming.photos : []),
  ]
  const visible: VisibleFiles = { folderId, photoIds: {} }
  for (const p of photos) {
    const key = `file:photo:${p.id}`
    const known = await ctx.sync.getRemoteId(key)
    if (!known || !(await ctx.cloud.fileInfo(known))) {
      const image = await ctx.store.getPhotoImage(p.id)
      // Sin su imagen aquí ni en la carpeta visible: la agrega el PC que la tiene, y mientras tanto
      // no se borra nada temporal.
      if (!image) continue
      await put(ctx, folderId, visiblePhotoFile(p, image.type), image, key)
    }
    visible.photoIds[p.id] = (await ctx.sync.getRemoteId(key))!
  }
  const pdfId = await ctx.sync.getRemoteId(`file:pdf:${id}`)
  if (pdfId && (await ctx.cloud.fileInfo(pdfId))) visible.pdfId = pdfId
  else if (pdfId) await ctx.sync.setRemoteId(`file:pdf:${id}`, '') // se borró a mano en Drive
  const record: ConsultationRecord = { version: 2, consultation: c, patient, photos, visible }
  await putRecord(ctx, doneFile(id), record)
  // Una importada nunca estuvo abierta: no tiene nada temporal que limpiar.
  if (!c.imported) await cleanTemporary(ctx.cloud, record)
  // La ficha antigua (visible) ya no hace falta.
  const legacy = await ctx.sync.getRemoteId(`file:consulta:${id}`)
  if (legacy) await ctx.cloud.trashFile(legacy)
}

/** Todos los archivos ocultos menos los que crecen sin fin y aquí no sirven. */
export const listTemporary = (cloud: CloudPort) =>
  cloud.listFiles({ appData: true, notNamePrefixes: [DONE, PATIENT] })

/**
 * Borra lo temporal de una consulta terminada, solo si en la nube están su ficha, el PDF y todas
 * las fotos elegidas. Una foto que nadie eligió ni descartó (tomada en otro PC) no se toca.
 */
export async function cleanTemporary(cloud: CloudPort, record: ConsultationRecord) {
  const { consultation: c, visible } = record
  if (!isSettled(c) || !visible?.pdfId) return false
  const files = [visible.pdfId, ...record.photos.map((p) => visible.photoIds[p.id])]
  for (const f of files) if (!f || !(await cloud.fileInfo(f))) return false
  if (!(await cloud.listFiles({ appData: true, name: doneFile(c.id) })).length) return false
  const done = new Set([...record.photos.map((p) => p.id), ...(c.droppedPhotoIds ?? [])])
  for (const f of await listTemporary(cloud)) {
    const mine = f.name.startsWith(PHOTO) && photoIdsIn(f.name).consultationId === c.id
    if ((mine && done.has(photoIdsIn(f.name).photoId)) || f.name === openFile(c.id))
      await cloud.deleteAppFile(f.id)
  }
  return true
}

/** Borra lo oculto de una consulta descartada. Llamar solo con su marca ya guardada en la nube. */
export async function cleanDiscarded(cloud: CloudPort, consultationId: string) {
  for (const f of await listTemporary(cloud)) {
    const mine =
      (f.name.startsWith(OPEN) && idIn(f.name, OPEN) === consultationId) ||
      (f.name.startsWith(PHOTO) && photoIdsIn(f.name).consultationId === consultationId)
    if (mine) await cloud.deleteAppFile(f.id)
  }
}

/** Envíos de un mismo informe cuya conversación se recuerda (#125). */
const MAX_THREADS = 5

async function upload(ctx: Ctx, item: OutboxItem) {
  switch (item.kind) {
    case 'patient': {
      const p = await ctx.store.getPatient(item.id)
      if (!p) return
      const text = JSON.stringify(p)
      const file = new Blob([text], { type: 'application/json' })
      const saved = await ctx.cloud.putAppFile(`${PATIENT}${p.id}.json`, file)
      // Es lo mismo que hay aquí: no hace falta bajarlo en la próxima pasada (#133).
      await remember(ctx.sync, saved.id, saved.modifiedTime)
      await ctx.sync.setRemoteId(`synced:patient:${p.id}`, fingerprint(text))
      return
    }
    case 'consultation': {
      const c = await ctx.store.getConsultation(item.id)
      if (!c) return
      if (isSettled(c)) return uploadSettled(ctx, c.id)
      const patient = await ctx.store.getPatient(c.patientId)
      if (!patient) throw new Error('El paciente no existe en este equipo')
      const here = await ctx.store.listPhotos(c.id)
      const coming = (await photosOnTheWay(ctx, c.id, here)).photos
      const record = { version: 2 as const, consultation: c, patient, photos: [...here, ...coming] }
      await putRecord(ctx, openFile(c.id), record, !coming.length)
      return
    }
    case 'photo': {
      const c = item.consultationId ? await ctx.store.getConsultation(item.consultationId) : undefined
      if (!c) return
      const image = await ctx.store.getPhotoImage(item.id)
      const photo = (await ctx.store.listPhotos(c.id)).find((p) => p.id === item.id)
      if (!image || !photo) return
      if (isSettled(c)) {
        // Terminada: las fotos elegidas suben a la carpeta visible junto con su ficha, que va antes.
        // Mientras eso no pase, esta foto sigue contando como sin copia en la nube (#127).
        if (photo.selected && !(await ctx.sync.getRemoteId(`file:photo:${photo.id}`)))
          throw new Error('Su consulta todavía no termina de subir')
        return
      }
      await ctx.cloud.putAppFile(hiddenPhotoFile(photo, image.type), image)
      return
    }
    case 'mail': {
      if (!item.blob || !item.mail) return
      if (!ctx.mail) throw new Error('Falta permiso para enviar correos')
      const { fileName, ...mail } = item.mail
      const { to } = mail
      const sent = await ctx.store.getConsultation(item.id)
      if (sent && isDiscarded(sent)) return
      // Ya salió este mismo correo (otra pestaña u otra pasada): no se repite.
      if (sent?.sentAt && sent.sentTo === to && sent.sentAt >= item.at) return
      // Se saca de la bandeja ANTES de enviar: un correo sale como máximo una vez.
      // Si el envío falla, vuelve a la bandeja para reintentarlo.
      if (!(await ctx.sync.done(item.key, item.at))) return
      let threadId: string | undefined
      try {
        const out = await ctx.mail.send({
          ...mail,
          attachment: { name: fileName, content: item.blob },
        })
        threadId = out?.threadId
      } catch (e) {
        const { attempts: _attempts, error: _error, ...again } = item
        await ctx.sync.enqueue(again)
        throw e
      }
      await inOrder(item.id, async () => {
        const c = await ctx.store.getConsultation(item.id)
        if (!c) return
        const now = new Date().toISOString()
        const updatedAt = stampAfter(c)
        // Es otro envío: lo que se sabía del anterior ya no vale, pero su conversación se sigue mirando.
        const { delivery: _old, mailThreads: before = [], ...rest } = c
        const mailThreads = threadId
          ? [...before.filter((id) => id !== threadId), threadId].slice(-MAX_THREADS)
          : undefined
        await ctx.store.saveConsultation({
          ...rest,
          status: 'enviada',
          sentTo: to,
          sentAt: now,
          ...(mailThreads ? { mailThreads } : {}),
          updatedAt,
        })
      })
      return
    }
    case 'trash': {
      const fileId = item.fileId ?? (await ctx.sync.getRemoteId(`file:photo:${item.id}`))
      if (fileId) await ctx.cloud.trashFile(fileId)
      return
    }
    case 'discard': {
      // Se terminó en otro PC antes de que este descarte llegara: vale la terminada.
      if ((await ctx.cloud.listFiles({ appData: true, name: doneFile(item.id) })).length) return
      // Primero la marca permanente; solo con ella guardada se borra lo demás.
      await ctx.cloud.writeAppFile(discardFile(item.id), JSON.stringify({ id: item.id, at: item.at }))
      await cleanDiscarded(ctx.cloud, item.id)
      // Lo que haya en la carpeta visible va a la papelera (30 días en Drive). La carpeta se va solo
      // si quedó vacía: otra consulta del mismo día y examen usa la misma.
      for (const key of [`file:consulta:${item.id}`, `file:pdf:${item.id}`]) {
        const fileId = await ctx.sync.getRemoteId(key)
        if (fileId) await ctx.cloud.trashFile(fileId)
      }
      const folderId = await ctx.sync.getRemoteId(`folder:${item.id}`)
      if (folderId && !(await ctx.cloud.listFiles({ parentId: folderId })).length)
        await ctx.cloud.trashFile(folderId)
      return
    }
    case 'pdf': {
      const mine = await ctx.store.getConsultation(item.id)
      if (!item.blob || !mine || isDiscarded(mine)) return
      const { c, folderId } = await folderFor(ctx, item.id)
      await put(ctx, folderId, reportFileName(c), item.blob, `file:pdf:${item.id}`)
      // El PDF llegó después que la ficha: se vuelve a subir para anotarlo y limpiar lo temporal.
      if (isSettled(c) && !(await ctx.sync.list()).some((i) => i.key === `consultation:${c.id}`))
        await ctx.sync.enqueue({
          key: `consultation:${c.id}`,
          kind: 'consultation',
          id: c.id,
          at: new Date().toISOString(),
        })
      return
    }
  }
}

/** Fotos que se suben a la vez: varias en paralelo llegan antes al otro PC (#75). */
const PHOTOS_AT_ONCE = 4
/** Informes importados que se suben a la vez (#133). */
export const IMPORTS_AT_ONCE = 4

/**
 * ¿Es de una importación (#62) y nadie lo ha tocado desde entonces? Sube al final y no frena el cierre: los
 * PDF originales siguen en su carpeta y la subida continúa al volver a abrir la app (#133).
 */
export async function isImport(store: StoragePort, item: OutboxItem) {
  if (item.kind === 'patient') {
    const p = await store.getPatient(item.id)
    if (!p || p.updatedAt !== p.createdAt) return false
    const all = await store.listConsultations(p.id)
    return all.length > 0 && all.every((c) => c.imported)
  }
  if (item.kind !== 'consultation' && item.kind !== 'pdf') return false
  const c = await store.getConsultation(item.id)
  return Boolean(c?.imported) && c!.updatedAt === c!.createdAt
}

/**
 * Lo importado, por informe: ficha del paciente, PDF y ficha de la consulta. Así cada informe queda completo
 * antes de seguir con otro. Los que ya fallaron van al final, para que no frenen al resto.
 */
async function importGroups(store: StoragePort, items: OutboxItem[]) {
  const patients = new Map(items.filter((i) => i.kind === 'patient').map((i) => [i.id, i]))
  const groups = new Map<string, OutboxItem[]>()
  for (const i of items) {
    if (i.kind === 'patient') continue
    const group = groups.get(i.id) ?? []
    if (!group.length) {
      const patientId = (await store.getConsultation(i.id))?.patientId ?? ''
      const patient = patients.get(patientId)
      if (patient) group.push(patient)
      patients.delete(patientId)
    }
    group.push(i)
    groups.set(i.id, group)
  }
  const step: Partial<Record<OutboxItem['kind'], number>> = { patient: 0, pdf: 1, consultation: 2 }
  const all = [...groups.values(), ...[...patients.values()].map((p) => [p])]
  const attempts = (g: OutboxItem[]) => Math.max(...g.map((i) => i.attempts))
  return all
    .map((g) => g.sort((a, b) => step[a.kind]! - step[b.kind]!))
    .sort((a, b) => attempts(a) - attempts(b))
}

/**
 * Sube la bandeja de salida. Primero lo del día: los datos (pacientes, consultas abiertas), para que el otro
 * PC sepa enseguida qué fotos vienen; después las fotos, varias a la vez, luego PDFs y correos, y las
 * consultas terminadas (necesitan su PDF arriba) y los descartes. Al final, lo importado (#133), que se deja
 * a medias si aparece algo más urgente.
 * Un error en un elemento no frena a los demás; si el token venció o la nube no responde, se detiene.
 */
export async function runBackup(ctx: Ctx): Promise<BackupResult> {
  const result: BackupResult = {
    uploaded: 0,
    mailed: 0,
    failed: 0,
    urgentFailed: 0,
    interrupted: false,
    needsReconnect: false,
    retry: false,
  }
  const items: OutboxItem[] = []
  const imported: OutboxItem[] = []
  for (const i of await ctx.sync.list()) ((await isImport(ctx.store, i)) ? imported : items).push(i)
  const settled = new Set<string>()
  for (const i of items) {
    if (i.kind !== 'consultation') continue
    const c = await ctx.store.getConsultation(i.id)
    if (c && isSettled(c)) settled.add(i.id)
  }
  const order: Record<OutboxItem['kind'], number> = {
    patient: 0,
    consultation: 1,
    photo: 2,
    pdf: 3,
    mail: 3,
    trash: 3,
    discard: 5,
  }
  const rank = (i: OutboxItem) => {
    if (i.kind === 'consultation' && settled.has(i.id)) return 4
    if (i.kind === 'photo' && settled.has(i.consultationId ?? '')) return 4.5
    return order[i.kind]
  }
  const ordered = [...items].sort((a, b) => rank(a) - rank(b))
  let stopped = false
  /** Devuelve si subió. */
  const one = async (item: OutboxItem) => {
    try {
      await upload(ctx, item)
      await ctx.sync.done(item.key, item.at)
      result.uploaded++
      ctx.onProgress?.(item)
      if (item.kind === 'mail') result.mailed++
      return true
    } catch (e) {
      if (e instanceof NeedsReconnect) {
        result.needsReconnect = true
        stopped = true
        return false
      }
      if (e instanceof TryAgain) {
        result.retry = true
        return false
      }
      if (e instanceof CloudUnavailable) stopped = true
      await ctx.sync.failed(item.key, e instanceof Error ? e.message : String(e))
      result.failed++
      return false
    }
  }
  for (let i = 0; i < ordered.length && !stopped;) {
    const batch =
      ordered[i].kind === 'photo'
        ? ordered.slice(i, i + PHOTOS_AT_ONCE).filter((x) => rank(x) === rank(ordered[i]))
        : [ordered[i]]
    await Promise.all(batch.map(one))
    i += batch.length
  }
  result.urgentFailed = result.failed

  const groups = stopped || !imported.length ? [] : await importGroups(ctx.store, imported)
  for (let i = 0; i < groups.length && !stopped; i += IMPORTS_AT_ONCE) {
    if (i && ctx.shouldYield?.()) {
      result.interrupted = true
      break
    }
    const report = async (group: OutboxItem[]) => {
      // Sin su PDF arriba, la ficha del informe espera a la próxima pasada.
      for (const item of group) if (stopped || !(await one(item))) return false
      return true
    }
    const done = await Promise.all(groups.slice(i, i + IMPORTS_AT_ONCE).map(report))
    // Ninguno subió (por ejemplo, el Drive está lleno): no se insiste con todos los demás.
    if (!done.some(Boolean)) break
  }
  return result
}

export const PROFILES_FILE = 'perfiles.json'

/** Une los perfiles del equipo con los de la nube y deja ambos iguales. */
export async function syncProfiles(cloud: CloudPort, local: Profile[]): Promise<Profile[]> {
  const raw = await cloud.readAppFile(PROFILES_FILE)
  const remote = raw ? parseProfiles(JSON.parse(raw)) : []
  const merged = mergeProfiles(local, remote)
  if (JSON.stringify(merged) !== JSON.stringify(remote)) {
    await cloud.writeAppFile(PROFILES_FILE, JSON.stringify({ version: 1, profiles: merged }, null, 2))
  }
  return merged
}
