export type ConsultationStatus = 'borrador' | 'terminada' | 'enviada'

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
  /**
   * Cuándo se terminó (#82). Desde ahí la consulta es solo lectura y ya no tiene fotos
   * no elegidas. Las antiguas no lo tienen y siguen editables.
   */
  finishedAt?: string
  /** Informe antiguo traído desde una carpeta (#62): su PDF original es el informe. */
  imported?: { fileName: string; hash: string }
  createdAt: string
  updatedAt: string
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
  photoLabel: 60,
  photosPerConsultation: 60,
} as const

export const STATUS_LABEL: Record<ConsultationStatus, string> = {
  borrador: 'En curso',
  terminada: 'Terminada',
  enviada: 'Enviada',
}

/** Terminada con el botón "Terminar consulta" (#82): solo lectura. */
export function isFinished(c: Consultation) {
  return Boolean(c.finishedAt)
}

/** Fotos que van al informe, en su orden. */
export function reportPhotos(photos: Photo[]): Photo[] {
  return photos.filter((p) => p.selected).sort((a, b) => a.order - b.order)
}
