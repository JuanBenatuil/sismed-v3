import type { Consultation, Photo } from '../domain/consultation'
import type { Patient } from '../domain/patient'
import type { ConsultationState } from '../domain/mergeConsultation'
import type { SyncStatePort } from '../ports/SyncStatePort'

/**
 * Archivos de la carpeta oculta de la app (ADR 0016):
 *   abierta-<consulta>.json          consulta sin terminar
 *   foto-<consulta>_<foto>.jpg       sus fotos, mientras está sin terminar
 *   terminada-<consulta>.json        ficha liviana de la consulta terminada o importada
 *   descartada-<consulta>.json       marca permanente: no vuelve a ningún PC
 *   paciente-<paciente>.json
 */
export const OPEN = 'abierta-'
export const DONE = 'terminada-'
export const DISCARDED = 'descartada-'
export const PHOTO = 'foto-'
export const PATIENT = 'paciente-'

export const openFile = (id: string) => `${OPEN}${id}.json`
export const doneFile = (id: string) => `${DONE}${id}.json`
export const discardFile = (id: string) => `${DISCARDED}${id}.json`

const extension = (type: string) => (type === 'image/png' ? 'png' : type === 'image/webp' ? 'webp' : 'jpg')

export const hiddenPhotoFile = (p: Photo, type: string) =>
  `${PHOTO}${p.consultationId}_${p.id}.${extension(type)}`

/** Nombre de la foto en la carpeta visible del paciente. */
export const visiblePhotoFile = (p: Photo, type: string) =>
  `foto ${p.takenAt.slice(0, 19).replace(/[T:]/g, '-')} ${p.id.slice(0, 6)}.${extension(type)}`

/** Id de la consulta en "abierta-<id>.json" y similares. */
export const idIn = (name: string, prefix: string) => name.slice(prefix.length).replace(/\.json$/, '')

export function photoIdsIn(name: string) {
  const [consultationId, photoId] = name
    .slice(PHOTO.length)
    .replace(/\.\w+$/, '')
    .split('_')
  return { consultationId, photoId }
}

/** Consulta terminada o importada: ya no se edita y su PDF es lo definitivo. */
export const isSettled = (c: Consultation) => Boolean(c.finishedAt || c.imported)

/** Dónde quedaron en la carpeta visible los archivos de una consulta terminada. */
export interface VisibleFiles {
  folderId: string
  pdfId?: string
  photoIds: Record<string, string>
}

export interface ConsultationRecord {
  version: 1 | 2
  consultation: Consultation
  patient?: Patient
  photos: Photo[]
  visible?: VisibleFiles
}

/** Última versión de la consulta que este PC y la nube compartían. */
export async function readBase(sync: SyncStatePort, id: string): Promise<ConsultationState | undefined> {
  const raw = await sync.getRemoteId(`base:${id}`)
  return raw ? (JSON.parse(raw) as ConsultationState) : undefined
}
export function writeBase(sync: SyncStatePort, id: string, state: ConsultationState) {
  const { consultation, photos } = state
  return sync.setRemoteId(`base:${id}`, JSON.stringify({ consultation, photos }))
}

/**
 * Versión de un archivo de la nube ya incorporada en este PC (`ver`), y si se trajo completa (`seen`).
 * Antes de reemplazar un archivo se mira que siga en `ver`: si no, otro PC lo cambió recién.
 */
export async function remember(sync: SyncStatePort, fileId: string, modifiedTime: string, complete = true) {
  await sync.setRemoteId(`ver:${fileId}`, modifiedTime)
  if (complete) await sync.setRemoteId(`seen:${fileId}`, modifiedTime)
}
