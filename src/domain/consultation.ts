import type { Delivery } from './delivery'

export type ConsultationStatus = 'borrador' | 'terminada' | 'enviada'

export type ConsultationStep = 1 | 2 | 3 | 4

/** Una consulta = un registro (y a futuro un archivo JSON en la nube, ADR 0003). */
export interface Consultation {
  id: string
  patientId: string
  /** Perfil del médico que la hizo (#9). Las antiguas no lo tienen. */
  profileId?: string
  /** AAAA-MM-DD */
  date: string
  kind: string
  /** Motivo o comentario breve del estudio, va en la ficha del PDF (#57). */
  reason?: string
  status: ConsultationStatus
  /** Texto del informe con formato mínimo, nunca HTML (ADR 0014, `domain/reportDoc`). */
  report?: string
  /** Último envío por correo al paciente (#15). */
  sentTo?: string
  sentAt?: string
  /** Conversaciones de Gmail de sus envíos, la del último al final (#125). Las antiguas no la tienen. */
  mailThreads?: string[]
  /** Qué se supo del último envío: respondida, rebotada o confirmada a mano (#125). */
  delivery?: Delivery
  /**
   * Cuándo se terminó (#82). Desde ahí la consulta es solo lectura y ya no tiene fotos
   * no elegidas. Las antiguas no lo tienen y siguen editables.
   */
  finishedAt?: string
  /** Fotos que el médico no eligió al terminar: los otros PCs también las borran. */
  droppedPhotoIds?: string[]
  /** Cuándo se descartó (#127): está en la papelera, con sus fotos, hasta que se recupera o se borra sola. */
  discardedAt?: string
  /** Fotos que tenía a la vista quien la descartó. Si aparece otra, no la vio: la consulta vuelve. */
  discardedPhotoIds?: string[]
  /** Archivos que van con el correo como enlace (#83): video del celular u otro archivo. */
  attachments?: Attachment[]
  /**
   * Paso donde quedó (1 Fotos, 2 Elegir fotos, 3 Informe, 4 Envío), para retomarla ahí en
   * cualquier PC. Las antiguas no lo tienen.
   */
  lastStep?: ConsultationStep
  /** Informe antiguo traído desde una carpeta (#62): su PDF original es el informe. */
  imported?: { fileName: string; hash: string }
  createdAt: string
  updatedAt: string
}

/** Adjunto ya guardado en el Drive del médico; el correo lleva su enlace (ADR 0006). */
export interface Attachment {
  /** Id del archivo en la nube. */
  fileId: string
  name: string
  /** Bytes. */
  size?: number
  mimeType?: string
  /** Enlace para verlo (cualquiera con el enlace). */
  link: string
  source: 'celular' | 'archivo'
  addedAt: string
}

/** Una foto de la consulta. La imagen (JPEG) se guarda aparte, por id. */
export interface Photo {
  id: string
  consultationId: string
  takenAt: string
  /** Va en el informe. */
  selected: boolean
  /** Posición en el informe (menor primero). */
  order: number
  label?: string
}

export const CONSULTATION_LIMITS = {
  /** Texto guardado, con las marcas de formato (#68). */
  report: 30_000,
  /** Caracteres visibles del informe (lo que cuenta el editor). */
  reportChars: 20_000,
  reason: 120,
  /** Título de una foto: lo que cabe en dos líneas bajo la imagen en el PDF. */
  photoLabel: 50,
  photosPerConsultation: 60,
  attachments: 10,
  /** Un video de un minuto del celular pesa ~100-200 MB; esto deja margen. */
  attachmentBytes: 1024 * 1024 * 1024,
} as const

const STATUS_LABEL: Record<ConsultationStatus, string> = {
  borrador: 'En curso',
  terminada: 'Terminada sin enviar',
  enviada: 'Enviada',
}

/** Terminada con el botón "Terminar consulta" (#82): solo lectura. */
export function isFinished(c: Consultation) {
  return Boolean(c.finishedAt)
}

/** Está en la papelera (#127). Si en otro PC se terminó, vale la terminada. */
export function isDiscarded(c: Consultation) {
  return Boolean(c.discardedAt) && !isFinished(c)
}

/** Días que una consulta descartada se puede recuperar. */
export const TRASH_DAYS = 30

/** La misma consulta, fuera de la papelera. */
export function undiscarded(c: Consultation): Consultation {
  const { discardedAt: _at, discardedPhotoIds: _ids, ...rest } = c
  return rest
}

/** Hay fotos que quien la descartó no vio (se tomaron en otro PC y no habían llegado). */
export function hasUnseenPhotos(c: Consultation, photos: Photo[]) {
  const seen = new Set(c.discardedPhotoIds ?? [])
  return isDiscarded(c) && photos.some((p) => !seen.has(p.id))
}

/** Se terminó y el informe no ha salido por correo: se advierte donde se vea la consulta. */
export function isUnsent(c: Consultation) {
  return isFinished(c) && c.status !== 'enviada'
}

/** Paso en el que se retoma una consulta. Sin dato (antigua), se deduce de lo que ya tiene. */
export function resumeStep(c: Consultation, hasPhotos: boolean): ConsultationStep {
  if (c.lastStep) return c.lastStep
  if (c.sentAt) return 4
  if (c.reason?.trim()) return 3
  // Con fotos ya tomadas no se vuelve a abrir la cámara.
  return hasPhotos ? 2 : 1
}

const STEP_NAME: Record<ConsultationStep, string> = {
  1: 'Fotos',
  2: 'Elegir fotos',
  3: 'Informe',
  4: 'Envío',
}

/** En qué va una consulta, con las mismas palabras en Inicio y en la ficha. */
export function stageLabel(c: Consultation, step: ConsultationStep): string {
  if (isFinished(c)) return STATUS_LABEL[c.status]
  return c.status === 'enviada' ? 'Enviada, falta terminar' : `Quedó en ${STEP_NAME[step]}`
}

/** Fotos que van al informe, en su orden. */
export function reportPhotos(photos: Photo[]): Photo[] {
  return photos.filter((p) => p.selected).sort((a, b) => a.order - b.order)
}

/** "38 MB", "850 KB": tamaño corto para mostrar. */
export function formatSize(bytes?: number) {
  if (bytes === undefined) return ''
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`
  const mb = bytes / (1024 * 1024)
  return `${mb < 10 ? mb.toFixed(1).replace('.', ',') : Math.round(mb)} MB`
}

/** Lo que se agrega al final del correo: un enlace por adjunto (#83). */
export function attachmentsText(list: Attachment[] = []) {
  if (!list.length) return ''
  return `\n\nAdjuntos:\n${list.map((a) => `- ${a.name}: ${a.link}`).join('\n')}`
}
