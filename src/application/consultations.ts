import {
  CONSULTATION_LIMITS,
  isDiscarded,
  isFinished,
  undiscarded,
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
  const draft = (await store.listConsultations(patientId)).find(
    (c) => c.status === 'borrador' && !isDiscarded(c),
  )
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
  const consultation = await store.getConsultation(consultationId)
  if (!consultation) return { ok: false, error: 'Esta consulta ya no existe. La foto no se guardó.' }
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
    // El médico elige cuáles van al informe; el orden en que las elige es el del informe.
    selected: false,
    order: Math.max(0, ...photos.map((p) => p.order)) + 1,
  }
  await store.addPhoto(photo, image)
  // La descartaron desde otro PC mientras aquí se tomaban fotos: la foto vale más que el descarte.
  if (isDiscarded(consultation)) await restoreConsultation(store, consultationId)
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
export function inOrder<T>(id: string, write: () => Promise<T>): Promise<T> {
  const next = (writes.get(id) ?? Promise.resolve()).then(write, write)
  writes.set(id, next)
  return next
}

/**
 * Hora del cambio, siempre posterior a la versión que se está editando: con el reloj de un PC
 * atrasado, lo escrito después igual queda como más nuevo (#95).
 */
export function stampAfter(c: Consultation, now = new Date()) {
  const next = Date.parse(c.updatedAt) + 1
  return new Date(Math.max(now.getTime(), Number.isNaN(next) ? 0 : next)).toISOString()
}

/** Terminada o en la papelera: no se edita. */
const isClosed = (c: Consultation) => isFinished(c) || isDiscarded(c)

/** Recuerda el paso donde quedó la consulta. */
export function saveLastStep(store: StoragePort, id: string, step: ConsultationStep) {
  return inOrder(id, async () => {
    const c = await store.getConsultation(id)
    if (!c || isClosed(c) || c.lastStep === step) return
    // Sin tocar updatedAt: moverse entre pasos no puede ganarle a lo escrito en otro PC.
    await store.saveConsultation({ ...c, lastStep: step })
  })
}

/** Guarda el texto del informe (autoguardado). Corta en el largo máximo. */
export async function saveReport(store: StoragePort, c: Consultation, report: string, now = new Date()) {
  return inOrder(c.id, async () => {
    // Se relee: el envío por correo pudo cambiar el estado mientras se escribía.
    const current = await store.getConsultation(c.id)
    // Se descartó o se terminó (aquí o en otro PC): lo que quedó escribiéndose no la cambia (#95).
    if (!current || isClosed(current)) return current ?? c
    const next = {
      ...current,
      report: report.slice(0, CONSULTATION_LIMITS.report),
      updatedAt: stampAfter(current, now),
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
    const current = await store.getConsultation(c.id)
    // Se descartó o se terminó (aquí o en otro PC): lo que quedó escribiéndose no la cambia (#95).
    if (!current || isClosed(current)) return current ?? c
    const next = {
      ...current,
      kind: template.name,
      ...(replaceText ? { report: template.text } : {}),
      updatedAt: stampAfter(current, now),
    }
    await store.saveConsultation(next)
    return next
  })
}

/** Guarda el motivo o comentario de la consulta (va en la ficha del PDF, #57). Se relee como el informe. */
export async function saveReason(store: StoragePort, c: Consultation, reason: string, now = new Date()) {
  return inOrder(c.id, async () => {
    const current = await store.getConsultation(c.id)
    // Se descartó o se terminó (aquí o en otro PC): lo que quedó escribiéndose no la cambia (#95).
    if (!current || isClosed(current)) return current ?? c
    const clean = reason.replace(/\s+/g, ' ').trim().slice(0, CONSULTATION_LIMITS.reason)
    const { reason: _old, ...rest } = current
    const next: Consultation = {
      ...rest,
      ...(clean ? { reason: clean } : {}),
      updatedAt: stampAfter(current, now),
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
  return inOrder(c.id, async () => {
    const current = await store.getConsultation(c.id)
    if (!current || isClosed(current)) return current ?? c
    const dropped = (await store.listPhotos(c.id)).filter((p) => !p.selected).map((p) => p.id)
    const now = stampAfter(current)
    const done: Consultation = {
      ...current,
      status: current.status === 'enviada' ? 'enviada' : 'terminada',
      finishedAt: now,
      droppedPhotoIds: dropped,
      updatedAt: now,
    }
    await store.saveConsultation(done)
    for (const id of dropped) await store.deletePhoto(id)
    return done
  })
}

/**
 * Descarta una consulta sin terminar (#85): pasa a la papelera con sus fotos y su informe, y se puede
 * recuperar por `TRASH_DAYS` días (#127). Una terminada o importada no se descarta. Devuelve si se descartó.
 */
export async function discardConsultation(store: StoragePort, id: string) {
  return inOrder(id, async () => {
    const c = await store.getConsultation(id)
    if (!c || isClosed(c) || c.imported) return false
    const now = stampAfter(c)
    const discardedPhotoIds = (await store.listPhotos(id)).map((p) => p.id)
    await store.saveConsultation({ ...c, discardedAt: now, discardedPhotoIds, updatedAt: now })
    return true
  })
}

/** Saca una consulta de la papelera (#127): vuelve a "Sin terminar" tal como estaba. */
export async function restoreConsultation(store: StoragePort, id: string) {
  return inOrder(id, async () => {
    const c = await store.getConsultation(id)
    if (!c || !isDiscarded(c)) return false
    await store.saveConsultation({ ...undiscarded(c), updatedAt: stampAfter(c) })
    return true
  })
}

/** Agrega un adjunto ya guardado en la nube (#83). Si ya estaba, no lo repite. */
export async function addAttachment(store: StoragePort, consultationId: string, a: Attachment) {
  return inOrder(consultationId, async () => {
    const c = await store.getConsultation(consultationId)
    if (!c) throw new Error('La consulta no existe')
    const list = (c.attachments ?? []).filter((x) => x.fileId !== a.fileId)
    const next = { ...c, attachments: [...list, a], updatedAt: stampAfter(c) }
    await store.saveConsultation(next)
    return next
  })
}

/** Saca un adjunto de la consulta (el archivo en la nube se manda a la papelera aparte). */
export async function removeAttachment(store: StoragePort, consultationId: string, fileId: string) {
  return inOrder(consultationId, async () => {
    const c = await store.getConsultation(consultationId)
    if (!c) return
    const attachments = (c.attachments ?? []).filter((x) => x.fileId !== fileId)
    await store.saveConsultation({ ...c, attachments, updatedAt: stampAfter(c) })
  })
}
