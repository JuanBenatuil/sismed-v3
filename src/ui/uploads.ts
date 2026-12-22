import { useSyncExternalStore } from 'react'
import { compressVideo, isVideo } from '../adapters/video/compress'
import type { UploadedFile, UploadStatus } from '../ports/CloudPort'

/** Lo que hace falta del respaldo (BackupController). Así se prueba con uno falso. */
export interface UploadsApi {
  openUpload(consultationId: string, name: string): Promise<string>
  uploadStatus(sessionUrl: string): Promise<UploadStatus>
  uploadFile(sessionUrl: string, file: Blob, onProgress?: (sent: number) => void): Promise<UploadedFile>
  attach(consultationId: string, file: UploadedFile, source: 'celular' | 'archivo'): Promise<void>
}

export interface Upload {
  id: string
  consultationId: string
  source: 'celular' | 'archivo'
  name: string
  /** Sesión de Drive (va en el QR). */
  url?: string
  startedAt: number
  /** waiting: todavía no llega nada; done: ya quedó en los adjuntos; failed: no llegará. */
  phase: 'preparing' | 'waiting' | 'sending' | 'done' | 'failed'
  /** Bytes que llegaron, o avance de 0 a 1 al preparar. */
  sent: number
  total?: number
  /** Qué pasó, para mostrarlo. En `waiting` y `sending` se sigue intentando. */
  problem?: string
  file?: UploadedFile
}

/** Cada cuánto el PC pregunta a Drive cuánto llegó del celular. */
export const POLL_MS = 1500
/** Si tras un rato no llega nada, se pregunta más de vez en cuando. */
const SLOW_AFTER_MS = 10 * 60_000
const SLOW_POLL_MS = 15_000
/** Un QR sin usar se olvida al día siguiente. */
const FORGET_MS = 24 * 60 * 60_000
const KEY = 'sismed.phoneUploads'

const errorText = (e: unknown) =>
  e instanceof Error && e.message ? e.message : 'No se pudo conectar con Drive. Revisa internet.'

function hhmm(d = new Date()) {
  return `${String(d.getHours()).padStart(2, '0')}.${String(d.getMinutes()).padStart(2, '0')}`
}

/**
 * Subidas de adjuntos en curso (#83, #112). Viven fuera de la pantalla: cerrar el QR, cambiar de paso
 * o recargar la app no hace perder un video que el celular todavía está mandando.
 */
export class Uploads {
  private items: Upload[] = []
  private listeners = new Set<() => void>()
  private timers = new Map<string, ReturnType<typeof setTimeout>>()
  private api: UploadsApi

  constructor(api: UploadsApi) {
    this.api = api
  }

  subscribe = (fn: () => void) => {
    this.listeners.add(fn)
    return () => void this.listeners.delete(fn)
  }
  list = () => this.items

  private commit(items: Upload[]) {
    this.items = items
    const keep = items.filter((u) => u.source === 'celular' && u.url && isPending(u))
    if (keep.length) localStorage.setItem(KEY, JSON.stringify(keep))
    else localStorage.removeItem(KEY)
    this.listeners.forEach((fn) => fn())
  }
  private patch(id: string, changes: Partial<Upload>) {
    this.commit(this.items.map((u) => (u.id === id ? { ...u, ...changes } : u)))
  }
  private add(u: Pick<Upload, 'consultationId' | 'source' | 'name' | 'phase' | 'total'>) {
    const id = crypto.randomUUID()
    this.commit([...this.items, { ...u, id, sent: 0, startedAt: Date.now() }])
    return id
  }

  /** Al abrir la app, sigue esperando los videos que quedaron a medio llegar. */
  resume() {
    let saved: Upload[] = []
    try {
      saved = JSON.parse(localStorage.getItem(KEY) ?? '[]') as Upload[]
    } catch {
      // Dañado: se parte de cero.
    }
    this.commit(saved.filter((u) => Date.now() - u.startedAt < FORGET_MS))
    for (const u of this.items) this.poll(u.id, 0)
  }

  stop() {
    this.timers.forEach(clearTimeout)
    this.timers.clear()
  }

  /** Abre la sesión para el QR. Llamar dentro de un clic. Devuelve el id al tiro. */
  startPhone(consultationId: string) {
    const name = `Video del celular ${hhmm()}`
    const id = this.add({ consultationId, source: 'celular', name, phase: 'waiting' })
    this.api.openUpload(consultationId, name).then(
      (url) => {
        this.patch(id, { url })
        this.poll(id)
      },
      (e) => this.patch(id, { phase: 'failed', problem: errorText(e) }),
    )
    return id
  }

  private poll(id: string, wait?: number) {
    const u = this.items.find((x) => x.id === id)
    if (!u?.url || !isPending(u)) return
    const slow = !u.sent && Date.now() - u.startedAt > SLOW_AFTER_MS
    this.timers.set(
      id,
      setTimeout(() => void this.check(id, u.url!), wait ?? (slow ? SLOW_POLL_MS : POLL_MS)),
    )
  }

  private async check(id: string, url: string) {
    const u = this.items.find((x) => x.id === id)
    if (!u) return
    try {
      const s = await this.api.uploadStatus(url)
      if (!this.items.some((x) => x.id === id)) return // se canceló mientras tanto
      if (s.state === 'expired')
        return this.patch(id, { phase: 'failed', problem: 'El enlace venció. Abre un QR nuevo.' })
      if (s.state === 'done') {
        await this.api.attach(u.consultationId, s.file, 'celular')
        return this.patch(id, { phase: 'done', file: s.file, problem: undefined })
      }
      this.patch(id, {
        phase: s.received > 0 ? 'sending' : 'waiting',
        sent: s.received,
        problem: undefined,
      })
    } catch {
      this.patch(id, { problem: 'Sin respuesta de Drive. Se sigue intentando…' })
    }
    this.poll(id)
  }

  /** Sube un archivo de este PC. Los videos se comprimen antes: pesan mucho menos. */
  async sendFile(consultationId: string, file: File) {
    const name = file.name.slice(0, 120) || 'Archivo'
    const id = this.add({ consultationId, source: 'archivo', name, phase: 'sending', total: file.size })
    try {
      let body: Blob = file
      if (isVideo(file)) {
        this.patch(id, { phase: 'preparing' })
        body = (await compressVideo(file, (f) => this.patch(id, { sent: f }))).blob
      }
      this.patch(id, { phase: 'sending', sent: 0, total: body.size })
      const url = await this.api.openUpload(consultationId, name)
      const done = await this.api.uploadFile(url, body, (sent) => this.patch(id, { sent }))
      await this.api.attach(consultationId, done, 'archivo')
      this.remove(id)
    } catch (e) {
      this.patch(id, { phase: 'failed', problem: errorText(e) })
    }
  }

  /** Deja de esperar un video, o quita un aviso de la lista. */
  remove(id: string) {
    clearTimeout(this.timers.get(id))
    this.timers.delete(id)
    this.commit(this.items.filter((u) => u.id !== id))
  }

  clear() {
    this.stop()
    this.commit([])
  }
}

/** Todavía puede llegar: si se envía el correo ahora, va sin ese archivo. */
export const isPending = (u: Upload) => u.phase !== 'done' && u.phase !== 'failed'

const NONE: Upload[] = []
const never = () => () => {}
const none = () => NONE

/** Subidas de una consulta, al día. */
export function useUploads(uploads: Uploads | undefined, consultationId: string) {
  const all = useSyncExternalStore(uploads?.subscribe ?? never, uploads?.list ?? none)
  return all.filter((u) => u.consultationId === consultationId)
}
