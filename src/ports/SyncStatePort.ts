/** Algo que falta subir a la nube. Se agrupa por `key`: varios cambios = una subida. */
export interface OutboxItem {
  /** `patient:<id>`, `consultation:<id>`, `photo:<id>` o `pdf:<consultationId>` */
  key: string
  kind: 'patient' | 'consultation' | 'photo' | 'pdf'
  id: string
  /** Solo para `photo`: su consulta. */
  consultationId?: string
  /** Cuándo cambió por última vez. */
  at: string
  attempts: number
  error?: string
  /** Solo para `pdf`: el archivo a subir. */
  blob?: Blob
}

/** Bandeja de salida y ids remotos conocidos (ADR 0004). Vive en el equipo. */
export interface SyncStatePort {
  /** Agrega o reemplaza por `key` (reinicia intentos). */
  enqueue(item: Omit<OutboxItem, 'attempts'>): Promise<void>
  /** Más antiguos primero. */
  list(): Promise<OutboxItem[]>
  /** Saca el elemento solo si no cambió desde `at` (si cambió mientras subía, queda para otra pasada). */
  done(key: string, at: string): Promise<void>
  failed(key: string, error: string): Promise<void>
  getRemoteId(key: string): Promise<string | undefined>
  setRemoteId(key: string, id: string): Promise<void>
}
