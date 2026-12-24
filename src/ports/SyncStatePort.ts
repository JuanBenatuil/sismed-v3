/** Algo que falta subir a la nube. Se agrupa por `key`: varios cambios = una subida. */
export interface OutboxItem {
  /**
   * `patient:<id>`, `consultation:<id>`, `photo:<id>`, `pdf:<consultationId>`, `mail:<consultationId>`
   * `trash:<photoId>` (foto borrada que hay que mandar a la papelera de la nube, #82)
   * o `discard:<consultationId>` (consulta descartada: su carpeta va a la papelera, #85).
   */
  key: string
  kind: 'patient' | 'consultation' | 'photo' | 'pdf' | 'mail' | 'trash' | 'discard'
  id: string
  /** Solo para `photo`: su consulta. */
  consultationId?: string
  /** Cuándo cambió por última vez. */
  at: string
  attempts: number
  error?: string
  /** Solo para `trash`: el archivo de la nube, anotado al borrar la foto. */
  fileId?: string
  /** Para `pdf` y `mail`: el PDF. */
  blob?: Blob
  /** Solo para `mail`: el correo a enviar (bandeja de salida, ADR 0005). */
  mail?: { to: string; subject: string; text: string; html?: string; logo?: string; fileName: string }
}

/** Bandeja de salida y ids remotos conocidos (ADR 0004). Vive en el equipo. */
export interface SyncStatePort {
  /** Agrega o reemplaza por `key` (reinicia intentos). */
  enqueue(item: Omit<OutboxItem, 'attempts'>): Promise<void>
  /** Más antiguos primero. */
  list(): Promise<OutboxItem[]>
  /**
   * Saca el elemento solo si no cambió desde `at` (si cambió mientras subía, queda para otra pasada).
   * Devuelve `true` solo a quien lo sacó: sirve para reclamarlo cuando hay varias pestañas.
   */
  done(key: string, at: string): Promise<boolean>
  failed(key: string, error: string): Promise<void>
  getRemoteId(key: string): Promise<string | undefined>
  setRemoteId(key: string, id: string): Promise<void>
}
