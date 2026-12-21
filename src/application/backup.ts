import type { Consultation, Photo } from '../domain/consultation'
import type { Patient } from '../domain/patient'
import { mergeProfiles, parseProfiles, type Profile } from '../domain/profile'
import { formatRun } from '../domain/run'
import { NeedsReconnect, type CloudPort } from '../ports/CloudPort'
import type { MailPort } from '../ports/MailPort'
import type { StoragePort } from '../ports/StoragePort'
import type { OutboxItem, SyncStatePort } from '../ports/SyncStatePort'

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
    await this.mark('consultation', c.id)
  }
  getConsultation(id: string) {
    return this.local.getConsultation(id)
  }
  listConsultations(patientId: string) {
    return this.local.listConsultations(patientId)
  }
  listConsultationsOn(date: string) {
    return this.local.listConsultationsOn(date)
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
    // La selección, el orden y el rótulo van en consulta.json.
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
    // Si la foto ya subió, su archivo va a la papelera de Drive. Si no alcanzó a subir, no sube.
    await this.mark('trash', photoId)
  }
  /**
   * Descarta una consulta (#85): se borra en el equipo, lo que faltaba subir de ella ya no sube,
   * y en la nube sus archivos van a la papelera y queda un aviso para que los otros PCs la saquen.
   */
  async deleteConsultation(id: string) {
    const photos = await this.local.listPhotos(id)
    await this.local.deleteConsultation(id)
    await dropPending(this.sync, id)
    // Cada foto que ya subió va a la papelera, igual que al borrar una foto (#82).
    for (const p of photos) await this.mark('trash', p.id)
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

/** Aviso en la carpeta oculta de la app: esta consulta se descartó (#85). */
export const discardFile = (consultationId: string) => `descartada-${consultationId}.json`

/** Deja el PDF del informe en la bandeja de salida (reemplaza al anterior de la misma consulta). */
export async function queueReportPdf(sync: SyncStatePort, consultationId: string, pdf: Blob) {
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

function photoFileName(photo: Photo, type: string) {
  const ext = type === 'image/png' ? 'png' : type === 'image/webp' ? 'webp' : 'jpg'
  return `foto ${photo.takenAt.slice(0, 19).replace(/[T:]/g, '-')} ${photo.id.slice(0, 6)}.${ext}`
}

export type BackupResult = {
  uploaded: number
  failed: number
  /** El token venció: la subida espera un clic del médico. */
  needsReconnect: boolean
}

type Ctx = {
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
  const known = await ctx.sync.getRemoteId(`folder:${c.id}`)
  if (known) return { c, patient, folderId: known }
  const folderId = await ctx.cloud.ensureFolder(path)
  await ctx.sync.setRemoteId(`folder:${c.id}`, folderId)
  return { c, patient, folderId }
}

async function put(ctx: Ctx, folderId: string, name: string, content: Blob, remoteKey: string) {
  const existing = await ctx.sync.getRemoteId(remoteKey)
  const id = await ctx.cloud.putFile(folderId, name, content, existing)
  if (id !== existing) await ctx.sync.setRemoteId(remoteKey, id)
}

/** Huella corta de un texto (FNV-1a), para saber si algo cambió sin guardar la copia. */
export function fingerprint(text: string) {
  let h = 0x811c9dc5
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193)
  return (h >>> 0).toString(16)
}

/** Lo que define una consulta para comparar versiones entre PCs (sin la copia del paciente). */
export function consultationFingerprint(c: Consultation, photos: Photo[]) {
  const sorted = [...photos].sort((a, b) => a.id.localeCompare(b.id))
  return fingerprint(JSON.stringify({ c, sorted }))
}

const json = (data: unknown) => new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' })

async function upload(ctx: Ctx, item: OutboxItem) {
  switch (item.kind) {
    case 'patient': {
      const p = await ctx.store.getPatient(item.id)
      if (!p) return
      const text = JSON.stringify(p)
      await ctx.cloud.writeAppFile(`paciente-${p.id}.json`, text)
      await ctx.sync.setRemoteId(`synced:patient:${p.id}`, fingerprint(text))
      return
    }
    case 'consultation': {
      const { c, patient, folderId } = await folderFor(ctx, item.id)
      const photos = await ctx.store.listPhotos(c.id)
      const data = { version: 1, consultation: c, patient, photos }
      await put(ctx, folderId, 'consulta.json', json(data), `file:consulta:${c.id}`)
      await ctx.sync.setRemoteId(`synced:consultation:${c.id}`, consultationFingerprint(c, photos))
      return
    }
    case 'photo': {
      const image = await ctx.store.getPhotoImage(item.id)
      const photos = item.consultationId ? await ctx.store.listPhotos(item.consultationId) : []
      const photo = photos.find((p) => p.id === item.id)
      if (!image || !photo) return
      const { folderId } = await folderFor(ctx, photo.consultationId)
      await put(ctx, folderId, photoFileName(photo, image.type), image, `file:photo:${photo.id}`)
      return
    }
    case 'mail': {
      if (!item.blob || !item.mail) return
      if (!ctx.mail) throw new Error('Falta permiso para enviar correos')
      const { to, subject, text, fileName } = item.mail
      const sent = await ctx.store.getConsultation(item.id)
      // Ya salió este mismo correo (otra pestaña u otra pasada): no se repite.
      if (sent?.sentAt && sent.sentTo === to && sent.sentAt >= item.at) return
      // Se saca de la bandeja ANTES de enviar: un correo sale como máximo una vez.
      // Si el envío falla, vuelve a la bandeja para reintentarlo.
      if (!(await ctx.sync.done(item.key, item.at))) return
      try {
        await ctx.mail.send({ to, subject, text, attachment: { name: fileName, content: item.blob } })
      } catch (e) {
        const { attempts: _attempts, error: _error, ...again } = item
        await ctx.sync.enqueue(again)
        throw e
      }
      const c = await ctx.store.getConsultation(item.id)
      if (c) {
        const now = new Date().toISOString()
        await ctx.store.saveConsultation({ ...c, status: 'enviada', sentTo: to, sentAt: now, updatedAt: now })
      }
      return
    }
    case 'trash': {
      const fileId = await ctx.sync.getRemoteId(`file:photo:${item.id}`)
      if (fileId) await ctx.cloud.trashFile(fileId)
      return
    }
    case 'discard': {
      // Primero el aviso para los otros PCs; después sus archivos a la papelera (30 días en Drive).
      // Las fotos ya se fueron con sus propios elementos `trash`. La carpeta se va solo si quedó
      // vacía: otra consulta del mismo día y examen usa la misma carpeta.
      await ctx.cloud.writeAppFile(discardFile(item.id), JSON.stringify({ id: item.id, at: item.at }))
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
      if (!item.blob) return
      const { c, folderId } = await folderFor(ctx, item.id)
      await put(ctx, folderId, reportFileName(c), item.blob, `file:pdf:${item.id}`)
      return
    }
  }
}

/** Fotos que se suben a la vez: varias en paralelo llegan antes al otro PC (#75). */
const PHOTOS_AT_ONCE = 4

/**
 * Sube la bandeja de salida. Primero los datos (pacientes, consultas), para que el otro PC sepa
 * enseguida qué fotos vienen; después las fotos, varias a la vez, y al final PDFs y correos.
 * Un error en un elemento no frena a los demás; si el token venció, se detiene y espera un clic.
 * Nunca borra nada local (la única baja es la papelera de fotos no elegidas al terminar, #82).
 */
export async function runBackup(ctx: Ctx): Promise<BackupResult> {
  const result: BackupResult = { uploaded: 0, failed: 0, needsReconnect: false }
  const items = await ctx.sync.list()
  const rank = (i: OutboxItem) =>
    i.kind === 'patient'
      ? 0
      : i.kind === 'consultation'
        ? 1
        : i.kind === 'photo'
          ? 2
          : i.kind === 'discard'
            ? 4
            : 3
  const ordered = [...items].sort((a, b) => rank(a) - rank(b))
  const one = async (item: OutboxItem) => {
    try {
      await upload(ctx, item)
      await ctx.sync.done(item.key, item.at)
      result.uploaded++
    } catch (e) {
      if (e instanceof NeedsReconnect) {
        result.needsReconnect = true
        return
      }
      await ctx.sync.failed(item.key, e instanceof Error ? e.message : String(e))
      result.failed++
    }
  }
  for (let i = 0; i < ordered.length && !result.needsReconnect;) {
    const batch =
      ordered[i].kind === 'photo'
        ? ordered.slice(i, i + PHOTOS_AT_ONCE).filter((x) => x.kind === 'photo')
        : [ordered[i]]
    await Promise.all(batch.map(one))
    i += batch.length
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
