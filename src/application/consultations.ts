import {
  CONSULTATION_LIMITS,
  isFinished,
  type Attachment,
  type Consultation,
  type Photo,
  type ConsultationStep,
} from '../domain/consultation'
import { DEFAULT_TEMPLATES, type ReportTemplate } from '../domain/reportTemplate'
import type { StoragePort } from '../ports/StoragePort'

export function localDate(d: Date) {
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

/**
 * Abre la consulta en curso del paciente o crea una nueva.
 * Así, apretar "Nueva consulta" dos veces no deja borradores duplicados.
 */
export async function openOrStartConsultation(
  store: StoragePort,
  patientId: string,
  now = new Date(),
  profileId?: string,
  template: ReportTemplate = DEFAULT_TEMPLATES[0],
): Promise<Consultation> {
  const draft = (await store.listConsultations(patientId)).find((c) => c.status === 'borrador')
  return draft ?? startConsultation(store, patientId, now, profileId, template)
}

/** Crea una consulta nueva aunque el paciente tenga otra sin terminar (#85). */
export async function startConsultation(
  store: StoragePort,
  patientId: string,
  now = new Date(),
  profileId?: string,
  template: ReportTemplate = DEFAULT_TEMPLATES[0],
): Promise<Consultation> {
  const iso = now.toISOString()
  const c: Consultation = {
    id: crypto.randomUUID(),
    patientId,
    ...(profileId ? { profileId } : {}),
    date: localDate(now),
    kind: template.name,
    status: 'borrador',
    lastStep: 1,
    report: template.text,
    createdAt: iso,
    updatedAt: iso,
  }
  await store.saveConsultation(c)
  return c
}

export type AddPhotoResult = { ok: true; photo: Photo } | { ok: false; error: string }

/** Guarda una foto capturada (local primero). Entra seleccionada, al final del informe. */
export async function addPhoto(
  store: StoragePort,
  consultationId: string,
  image: Blob,
  now = new Date(),
): Promise<AddPhotoResult> {
  if (!image.type.startsWith('image/')) return { ok: false, error: 'El archivo no es una imagen.' }
  const photos = await store.listPhotos(consultationId)
  if (photos.length >= CONSULTATION_LIMITS.photosPerConsultation) {
    return {
      ok: false,
      error: `Máximo ${CONSULTATION_LIMITS.photosPerConsultation} fotos por consulta.`,
    }
  }
  const last = photos.at(-1)?.takenAt
  // Dos capturas en el mismo milisegundo deben conservar su orden.
  const takenAt =
    last && last >= now.toISOString() ? new Date(Date.parse(last) + 1).toISOString() : now.toISOString()
  const photo: Photo = {
    id: crypto.randomUUID(),
    consultationId,
    takenAt,
    selected: true,
    order: Math.max(0, ...photos.map((p) => p.order)) + 1,
  }
  await store.addPhoto(photo, image)
  return { ok: true, photo }
}

/** Incluye o quita una foto del informe. Al volver a incluirla, queda al final. */
export async function togglePhoto(store: StoragePort, photo: Photo, all: Photo[]) {
  const selected = !photo.selected
  const order = selected ? Math.max(0, ...all.map((p) => p.order)) + 1 : photo.order
  await store.updatePhoto({ ...photo, selected, order })
}

/** Incluye o quita todas las fotos. Al incluir, las nuevas quedan al final en orden de captura. */
export async function selectAllPhotos(store: StoragePort, all: Photo[], selected: boolean) {
  let next = Math.max(0, ...all.map((p) => p.order))
  for (const p of all) {
    if (p.selected === selected) continue
    await store.updatePhoto({ ...p, selected, order: selected ? ++next : p.order })
  }
}

/** Mueve una foto del informe una posición antes (-1) o después (+1). */
export async function movePhoto(store: StoragePort, photo: Photo, inReport: Photo[], dir: -1 | 1) {
  const i = inReport.findIndex((p) => p.id === photo.id)
  const other = inReport[i + dir]
  if (i < 0 || !other) return
  await store.updatePhoto({ ...photo, order: other.order })
  await store.updatePhoto({ ...other, order: photo.order })
}

export async function labelPhoto(store: StoragePort, photo: Photo, label: string) {
  const clean = label.trim().slice(0, CONSULTATION_LIMITS.photoLabel)
  const { label: _old, ...rest } = photo
  await store.updatePhoto(clean ? { ...rest, label: clean } : rest)
}

const writes = new Map<string, Promise<unknown>>()

/** Las escrituras de una consulta leen y vuelven a guardar: van en fila para no pisarse. */
function inOrder<T>(id: string, write: () => Promise<T>): Promise<T> {
  const next = (writes.get(id) ?? Promise.resolve()).then(write, write)
  writes.set(id, next)
  return next
}

/** Recuerda el paso donde quedó la consulta. */
export function saveLastStep(store: StoragePort, id: string, step: ConsultationStep) {
  return inOrder(id, async () => {
    const c = await store.getConsultation(id)
    if (!c || isFinished(c) || c.lastStep === step) return
    // Sin tocar updatedAt: moverse entre pasos no puede ganarle a lo escrito en otro PC.
    await store.saveConsultation({ ...c, lastStep: step })
  })
}

/** Guarda el texto del informe (autoguardado). Corta en el largo máximo. */
export async function saveReport(store: StoragePort, c: Consultation, report: string, now = new Date()) {
  return inOrder(c.id, async () => {
    // Se relee: el envío por correo pudo cambiar el estado mientras se escribía.
    const current = (await store.getConsultation(c.id)) ?? c
    const next = {
      ...current,
      report: report.slice(0, CONSULTATION_LIMITS.report),
      updatedAt: now.toISOString(),
    }
    await store.saveConsultation(next)
    return next
  })
}

/**
 * Cambia el examen de la consulta según una plantilla. El texto se reemplaza solo si se pide
 * (por ejemplo, si el médico aún no lo había tocado). Se relee para no pisar otros cambios.
 */
export async function applyTemplate(
  store: StoragePort,
  c: Consultation,
  template: ReportTemplate,
  replaceText: boolean,
  now = new Date(),
) {
  return inOrder(c.id, async () => {
    const current = (await store.getConsultation(c.id)) ?? c
    const next = {
      ...current,
      kind: template.name,
      ...(replaceText ? { report: template.text } : {}),
      updatedAt: now.toISOString(),
    }
    await store.saveConsultation(next)
    return next
  })
}

/** Guarda el motivo o comentario de la consulta (va en la ficha del PDF, #57). Se relee como el informe. */
export async function saveReason(store: StoragePort, c: Consultation, reason: string, now = new Date()) {
  return inOrder(c.id, async () => {
    const current = (await store.getConsultation(c.id)) ?? c
    const clean = reason.replace(/\s+/g, ' ').trim().slice(0, CONSULTATION_LIMITS.reason)
    const { reason: _old, ...rest } = current
    const next: Consultation = {
      ...rest,
      ...(clean ? { reason: clean } : {}),
      updatedAt: now.toISOString(),
    }
    await store.saveConsultation(next)
    return next
  })
}

/**
 * Termina la consulta (#82): borra las fotos no elegidas y la deja solo para leer.
 * Si ya se envió, sigue como "Enviada"; si no, queda "Terminada".
 */
export async function finishConsultation(store: StoragePort, c: Consultation): Promise<Consultation> {
  for (const p of await store.listPhotos(c.id)) if (!p.selected) await store.deletePhoto(p.id)
  const now = new Date().toISOString()
  const done: Consultation = {
    ...c,
    status: c.status === 'enviada' ? 'enviada' : 'terminada',
    finishedAt: now,
    updatedAt: now,
  }
  await store.saveConsultation(done)
  return done
}

/**
 * Descarta una consulta sin terminar (#85): se borran sus fotos y su informe; el paciente queda.
 * Una terminada o importada no se descarta. Devuelve si se borró.
 */
export async function discardConsultation(store: StoragePort, id: string) {
  const c = await store.getConsultation(id)
  if (!c || isFinished(c) || c.imported) return false
  await store.deleteConsultation(id)
  return true
}

/** Agrega un adjunto ya guardado en la nube (#83). Si ya estaba, no lo repite. */
export async function addAttachment(store: StoragePort, consultationId: string, a: Attachment) {
  const c = await store.getConsultation(consultationId)
  if (!c) throw new Error('La consulta no existe')
  const list = (c.attachments ?? []).filter((x) => x.fileId !== a.fileId)
  const next = { ...c, attachments: [...list, a], updatedAt: new Date().toISOString() }
  await store.saveConsultation(next)
  return next
}

/** Saca un adjunto de la consulta (el archivo en la nube se manda a la papelera aparte). */
export async function removeAttachment(store: StoragePort, consultationId: string, fileId: string) {
  const c = await store.getConsultation(consultationId)
  if (!c) return
  const attachments = (c.attachments ?? []).filter((x) => x.fileId !== fileId)
  await store.saveConsultation({ ...c, attachments, updatedAt: new Date().toISOString() })
}
