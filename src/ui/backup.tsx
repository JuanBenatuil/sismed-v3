import { createContext, useContext, useSyncExternalStore } from 'react'
import {
  folderFor,
  isImport,
  queueReportMail,
  queueReportPdf,
  runBackup,
  syncProfiles,
} from '../application/backup'
import { doneFile } from '../application/cloudRecords'
import { addAttachment, removeAttachment } from '../application/consultations'
import { runPull } from '../application/pull'
import { checkDeliveries, readReplies } from '../application/tracking'
import { notifyDataChanged } from './storage'
import { Uploads } from './uploads'
import type { Consultation } from '../domain/consultation'
import type { Profile } from '../domain/profile'
import type { AuthPort } from '../ports/AuthPort'
import { NeedsReconnect, type CloudPort, type UploadedFile } from '../ports/CloudPort'
import type { MailPort } from '../ports/MailPort'
import type { StoragePort } from '../ports/StoragePort'
import type { OutboxItem, SyncStatePort } from '../ports/SyncStatePort'

export type BackupState = {
  email: string | null
  online: boolean
  pending: number
  /** idle: al día o esperando; needsClick: el acceso venció y espera un clic. */
  phase: 'idle' | 'uploading' | 'needsClick' | 'error'
  error?: string
  /** Fotos que todavía no tienen copia en la nube (#127). */
  photos: number
  /** Correos que esperan salir. */
  mails: number
  /** De lo pendiente, lo que no es de una importación: es lo que frena el cierre (#133). */
  urgent: number
  /** Informes importados: cuántos faltan, de cuántos, y los minutos que quedan si ya se puede calcular. */
  imports: { left: number; total: number; minutes?: number }
  /** Queda algo por subir y no está avanzando: sin red, falta un clic o Drive falló. */
  stuck: boolean
  /** Se intentó cerrar la app con cosas por subir y el médico se quedó. */
  closing: boolean
  /** Aviso de la última vez que se trajeron datos de otro PC (conflicto, RUN repetido). */
  notice?: string
  /** Seguimiento de los informes enviados (#125): activado, última revisión y si la última falló. */
  tracking: boolean
  trackedAt?: string
  trackFailed?: boolean
  /** Se puede leer en la app lo que contestaron (#139). */
  reading: boolean
}

const OFF: BackupState = {
  email: null,
  online: true,
  pending: 0,
  phase: 'idle',
  photos: 0,
  mails: 0,
  urgent: 0,
  imports: { left: 0, total: 0 },
  stuck: false,
  closing: false,
  tracking: false,
  reading: false,
}

type Deps = {
  /** Con bandeja de salida (lo que se sube). */
  store: StoragePort
  /** Directo al equipo, para guardar lo que llega de otro PC sin volver a subirlo. */
  local: StoragePort
  sync: SyncStatePort
  cloud: CloudPort
  mail?: MailPort
  auth: AuthPort
  /** Perfiles del equipo; tras subir se reciben los unidos con la nube. */
  profiles: { list: () => Profile[]; merge: (merged: Profile[]) => void }
}

const RENEW_EVERY_MS = 10 * 60 * 1000
/** Con la app a la vista, cada cuánto se traen los cambios de otro PC (#75). */
export const PULL_VISIBLE_MS = 10_000
/** Con la app oculta o minimizada. */
export const PULL_HIDDEN_MS = 60_000
/** Cada cuánto se revisa todo (terminadas, pacientes y archivos antiguos), no solo las abiertas. */
const FULL_EVERY_MS = 5 * 60_000
/** Cada cuánto se buscan respuestas y rebotes de los informes enviados (#125). */
export const TRACK_EVERY_MS = 5 * 60_000
/** Al abrir Enviados se revisa de inmediato, salvo que se acabe de hacer. */
const TRACK_AGAIN_MS = 30_000
/** Con algo pendiente y sin que nada suba en este tiempo, se avisa que la subida no avanza (#133). */
export const STALL_MS = 60_000
/** Desde cuántos informes subidos se calcula cuánto falta. */
const PACE_AFTER = 5
/** De cuántos informes era la importación, para que el avance siga igual al volver a abrir la app. */
const IMPORT_KEY = 'sismed.importacion'

/**
 * Coordina el respaldo: sube la bandeja de salida cuando hay red y acceso, y renueva el acceso
 * dentro de un clic del médico cuando venció (no hay otra forma sin backend, ver PoC #4).
 */
/** Nombre del candado compartido entre pestañas (Web Locks API). */
const BACKUP_LOCK = 'sismed-respaldo'

export class BackupController {
  /** Videos del celular y archivos que se están subiendo (#112). */
  readonly uploads = new Uploads(this)
  private deps: Deps
  private state: BackupState
  private listeners = new Set<() => void>()
  private timer?: ReturnType<typeof setTimeout>
  private running = false
  private again = false
  private leaving = false
  private lastRenew = 0
  private counts = 0
  private counted = 0
  /** Lo que ya se sabe que es de una importación, para no volver a mirarlo en cada conteo. */
  private known = new Set<string>()
  /** Desde cuándo se mide el ritmo de la importación. */
  private pace?: { at: number; left: number }
  /** Desde cuándo hay algo pendiente y nada sube. */
  private idleSince?: number
  private lastFull = -Infinity
  private lastTrack = -Infinity
  private tracked = new Map<string, number>()

  constructor(deps: Deps) {
    this.deps = deps
    this.state = {
      ...OFF,
      email: deps.auth.email(),
      online: navigator.onLine,
      tracking: deps.auth.canTrack(),
      reading: deps.auth.canRead(),
    }
  }

  /** Arranca: escucha la red, renueva en clics y sube lo pendiente. Devuelve cómo detenerlo. */
  start() {
    const onOnline = () => {
      this.set({ online: navigator.onLine })
      this.schedule(0)
    }
    const onClick = (e: MouseEvent) => this.renewOnClick(e)
    // Al volver a esta ventana (por ejemplo, tras trabajar en el otro PC) se traen los cambios ya.
    const onVisible = () => {
      if (document.visibilityState === 'visible') this.schedule(0)
    }
    window.addEventListener('online', onOnline)
    window.addEventListener('offline', onOnline)
    window.addEventListener('focus', onVisible)
    document.addEventListener('visibilitychange', onVisible)
    document.addEventListener('click', onClick, true)
    const offAuth = this.deps.auth.onChange(() =>
      this.set({
        email: this.deps.auth.email(),
        tracking: this.deps.auth.canTrack(),
        reading: this.deps.auth.canRead(),
      }),
    )
    this.uploads.resume()
    let ticks = 0
    const tick = setInterval(() => {
      ticks++
      const hidden = document.visibilityState === 'hidden'
      if (!hidden || ticks % (PULL_HIDDEN_MS / PULL_VISIBLE_MS) === 0) this.schedule(0)
    }, PULL_VISIBLE_MS)
    if (this.state.email && navigator.onLine) void this.deps.auth.prepare().catch(() => {})
    this.schedule(0)
    return () => {
      window.removeEventListener('online', onOnline)
      window.removeEventListener('offline', onOnline)
      window.removeEventListener('focus', onVisible)
      document.removeEventListener('visibilitychange', onVisible)
      document.removeEventListener('click', onClick, true)
      offAuth()
      this.uploads.stop()
      clearInterval(tick)
      clearTimeout(this.timer)
    }
  }

  subscribe = (fn: () => void) => {
    this.listeners.add(fn)
    return () => void this.listeners.delete(fn)
  }
  getState = () => this.state

  private set(patch: Partial<BackupState>) {
    this.state = { ...this.state, ...patch }
    this.listeners.forEach((fn) => fn())
  }

  /** Se llama tras cada cambio local: espera un poco para juntar cambios seguidos. */
  schedule(delay = 1500) {
    void this.count()
    clearTimeout(this.timer)
    this.timer = setTimeout(() => void this.run(), delay)
  }

  /** Cuánto falta por subir, siempre al día: al cerrar la ventana no hay tiempo de averiguarlo (#127). */
  private async count() {
    const turn = ++this.counts
    const list = await this.deps.sync.list()
    const reports = new Set<string>()
    let urgent = 0
    for (const i of list) {
      const id = `${i.key} ${i.at}`
      const imported = this.known.has(id) || (await isImport(this.deps.store, i))
      if (imported) this.known.add(id)
      else urgent++
      if (imported && i.kind !== 'patient') reports.add(i.id)
    }
    // Un conteo que empezó después ya terminó: ese manda.
    if (turn < this.counted) return list
    this.counted = turn
    if (!list.length) this.known.clear()
    this.set({
      pending: list.length,
      photos: list.filter((i) => i.kind === 'photo').length,
      mails: list.filter((i) => i.kind === 'mail').length,
      urgent,
      imports: this.importProgress(reports.size),
      ...(list.length ? {} : { stuck: false }),
    })
    return list
  }

  private importProgress(left: number): BackupState['imports'] {
    const saved = localStorage.getItem(IMPORT_KEY)
    const was = saved ? (JSON.parse(saved) as { left: number; total: number }) : { left: 0, total: 0 }
    if (!left) {
      if (saved) localStorage.removeItem(IMPORT_KEY)
      this.pace = undefined
      return { left: 0, total: 0 }
    }
    // Si aparecen más (otra carpeta importada), se suman al total.
    const total = was.total + Math.max(0, left - was.left)
    if (left !== was.left || total !== was.total)
      localStorage.setItem(IMPORT_KEY, JSON.stringify({ left, total }))
    const now = performance.now()
    // Detenida no cuenta: el ritmo se mide desde que vuelve a avanzar.
    if (!this.pace || left > this.pace.left || this.state.stuck) this.pace = { at: now, left }
    const done = this.pace.left - left
    if (done < PACE_AFTER) return { left, total }
    return { left, total, minutes: Math.ceil((((now - this.pace.at) / done) * left) / 60_000) }
  }

  /**
   * ¿Hay que frenar el cierre? Solo con una cuenta conectada: sin ella no hay copia que esperar. Una
   * importación no frena: sigue subiendo al volver a abrir la app (#133).
   */
  holdClose() {
    return Boolean(this.state.email) && this.state.urgent > 0 && !this.leaving
  }
  /** El médico eligió no cerrar: se le muestra cuánto falta y se sigue subiendo. */
  stayed() {
    this.set({ closing: true })
    this.schedule(0)
  }
  closeAnswered() {
    this.set({ closing: false })
  }
  /** La app se recarga para actualizarse: lo pendiente sigue en el equipo y sube al volver a abrir. */
  letReload() {
    this.leaving = true
  }

  async run() {
    if (this.running) {
      this.again = true
      return
    }
    this.running = true
    try {
      // Con varias pestañas abiertas, solo una sube a la vez (si no, un correo podía salir repetido).
      const locks = typeof navigator !== 'undefined' ? navigator.locks : undefined
      if (locks) {
        await locks.request(BACKUP_LOCK, { ifAvailable: true }, async (lock) => {
          if (lock) await this.runOnce()
        })
      } else await this.runOnce()
    } finally {
      this.running = false
      if (this.again) {
        this.again = false
        this.schedule(0)
      }
    }
  }

  private async runOnce() {
    try {
      const { auth } = this.deps
      const pending = (await this.count()).length
      const stuck = pending > 0
      if (!this.state.email || !navigator.onLine) return this.set({ phase: 'idle', stuck })
      if (!auth.hasToken()) return this.set({ phase: pending ? 'needsClick' : 'idle', stuck })
      // Si venía sin avanzar, se sigue diciendo por qué hasta que algo suba (#133).
      this.set({ phase: 'uploading', ...(this.state.stuck ? {} : { error: undefined }) })
      this.deps.profiles.merge(await syncProfiles(this.deps.cloud, this.deps.profiles.list()))
      const full = performance.now() - this.lastFull > FULL_EVERY_MS
      const pulled = await runPull({ ...this.deps, full })
      // Si faltó algo, la próxima revisión completa es en un minuto, no en cada pasada.
      if (full) this.lastFull = performance.now() - (pulled.incomplete ? FULL_EVERY_MS - 60_000 : 0)
      if (pulled.patients || pulled.consultations) notifyDataChanged()
      const notices = [
        ...(pulled.conflicts
          ? [
              'Una consulta cambió en dos equipos: quedó la versión más nueva y la otra se guardó como copia en Drive.',
            ]
          : []),
        ...new Set(pulled.warnings),
      ]
      if (notices.length) this.set({ notice: notices.join(' ') })
      const r = await runBackup({
        ...this.deps,
        profileName: this.profileName,
        onProgress: (item) => {
          // Que entre la ficha de un paciente no dice que los archivos ya pasen (Drive lleno).
          if (this.state.stuck && item.kind !== 'patient') this.set({ stuck: false, error: undefined })
          void this.count()
        },
        // Llegó algo nuevo, o toca traer lo del otro PC: la importación espera (#133).
        shouldYield: () => this.again,
      })
      // La pantalla abierta debe saber que el informe ya se envió.
      if (r.mailed) notifyDataChanged()
      const left = await this.count()
      if (!left.length || r.uploaded) this.idleSince = undefined
      else this.idleSince ??= performance.now()
      const stalled = this.idleSince !== undefined && performance.now() - this.idleSince > STALL_MS
      // Un informe importado que falló no es alarma mientras los demás sigan subiendo.
      const failed = r.interrupted ? r.urgentFailed > 0 : r.failed > 0
      this.set({
        stuck: left.length > 0 && (r.needsReconnect || failed || stalled),
        phase: r.needsReconnect
          ? 'needsClick'
          : failed || stalled
            ? 'error'
            : r.interrupted
              ? 'uploading'
              : 'idle',
        error: failed || stalled ? left.find((i) => i.error)?.error : undefined,
      })
      if (r.retry) this.schedule()
      if (!r.needsReconnect) await this.track()
    } catch (e) {
      const stuck = this.state.pending > 0
      if (e instanceof NeedsReconnect) return this.set({ phase: 'needsClick', stuck })
      this.set({ stuck, phase: 'error', error: e instanceof Error ? e.message : String(e) })
    }
  }

  /** Busca respuestas y rebotes. Si falla, el respaldo no se ve afectado: se reintenta solo. */
  private async track() {
    const { mail, store, auth } = this.deps
    if (!mail || !auth.canTrack() || performance.now() - this.lastTrack < TRACK_EVERY_MS) return
    this.lastTrack = performance.now()
    try {
      const found = await checkDeliveries(store, mail, this.tracked)
      this.set({ trackedAt: new Date().toISOString(), trackFailed: false })
      if (found) notifyDataChanged()
    } catch (e) {
      if (e instanceof NeedsReconnect) {
        this.lastTrack = -Infinity
        throw e
      }
      this.set({ trackFailed: true })
    }
  }

  /** Al abrir Enviados: revisa ya, sin esperar los 5 minutos. */
  trackSoon() {
    if (!this.state.tracking || performance.now() - this.lastTrack < TRACK_AGAIN_MS) return
    this.lastTrack = -Infinity
    this.schedule(0)
  }

  /** Pide el permiso de seguimiento. Llamar dentro de un clic. Devuelve si el médico lo dio. */
  async enableTracking() {
    const tracking = await this.deps.auth.enableTracking()
    this.set({ tracking })
    if (tracking) {
      this.lastTrack = -Infinity
      this.schedule(0)
    }
    return tracking
  }

  /** Pide el permiso para leer respuestas. Llamar dentro de un clic. Devuelve si el médico lo dio. */
  async enableReading() {
    const { auth } = this.deps
    const reading = await auth.enableReading()
    // Leer incluye el seguimiento.
    this.set({ reading, tracking: auth.canTrack() })
    return reading
  }

  /** Lo que contestó el paciente. Llamar dentro de un clic (puede tener que renovar el acceso). */
  async readReplies(c: Consultation) {
    const { mail, auth } = this.deps
    if (!mail?.readThread || !mail.readReply) return []
    if (!auth.hasToken()) await auth.renew()
    return readReplies(mail, c)
  }

  /** Dónde ver una conversación en el correo de la cuenta conectada. */
  threadUrl(threadId?: string) {
    const { email } = this.state
    return threadId && email ? this.deps.mail?.threadUrl?.(threadId, email) : undefined
  }

  private profileName = (id?: string) =>
    this.deps.profiles.list().find((p) => p.id === id)?.name ?? 'Sin perfil'

  prepareAuth() {
    return this.deps.auth.prepare()
  }

  /** Conectar la cuenta. Llamar dentro de un clic. */
  async connect() {
    const email = await this.deps.auth.connect()
    this.set({ email })
    await this.run()
  }

  /** "Subir ahora": renueva si hace falta (dentro del clic) y sube. */
  async uploadNow() {
    if (!this.deps.auth.hasToken()) await this.deps.auth.renew()
    // Vuelve a avanzar; si falla, la pasada lo marca de nuevo.
    if (navigator.onLine) this.set({ stuck: false })
    await this.run()
  }

  /** El PDF del informe también se respalda (reemplaza al anterior). */
  async queuePdf(consultationId: string, pdf: Blob) {
    await queueReportPdf(this.deps.sync, consultationId, pdf)
    this.schedule()
  }

  /**
   * Consulta terminada sin PDF en la nube (se terminó antes de que alcanzara a generarse, o alguien
   * lo borró en Drive): se sube el que se está mostrando. Las de versiones anteriores no se tocan.
   */
  async queueMissingPdf(consultationId: string, pdf: Blob) {
    const { sync } = this.deps
    const queued = new Set((await sync.list()).map((i) => i.key))
    if (queued.has(`pdf:${consultationId}`) || (await sync.getRemoteId(`file:pdf:${consultationId}`))) return
    const known = await sync.getRemoteId(`rec:${doneFile(consultationId)}`)
    if (known || queued.has(`consultation:${consultationId}`)) await this.queuePdf(consultationId, pdf)
  }

  /** Deja el correo en la bandeja de salida y, si se puede, lo envía ya. Llamar dentro de un clic. */
  async queueMail(consultationId: string, pdf: Blob, mail: NonNullable<OutboxItem['mail']>) {
    await queueReportMail(this.deps.sync, consultationId, pdf, mail)
    if (this.state.email && navigator.onLine) await this.uploadNow().catch(() => this.run())
    else await this.run()
  }

  /** Correo de esta consulta que espera en la bandeja de salida, si hay. */
  async pendingMail(consultationId: string) {
    return (await this.deps.sync.list()).find((i) => i.key === `mail:${consultationId}`)
  }

  /**
   * Abre una subida a la carpeta de la consulta en Drive (#83). Devuelve la URL de la sesión, que va
   * en el QR para el celular. Llamar dentro de un clic (puede tener que renovar el acceso).
   */
  async openUpload(consultationId: string, name: string) {
    if (!this.deps.auth.hasToken()) await this.deps.auth.renew()
    const { folderId } = await folderFor({ ...this.deps, profileName: this.profileName }, consultationId)
    return this.deps.cloud.startUpload(folderId, name)
  }

  uploadStatus(sessionUrl: string) {
    return this.deps.cloud.uploadStatus(sessionUrl)
  }

  uploadFile(sessionUrl: string, file: Blob, onProgress?: (sent: number) => void) {
    return this.deps.cloud.uploadFile(sessionUrl, file, onProgress)
  }

  /** El archivo ya subido queda con enlace para el paciente y se suma a la consulta. */
  async attach(consultationId: string, file: UploadedFile, source: 'celular' | 'archivo') {
    // Se descartó la consulta mientras el video llegaba: no queda dónde ponerlo.
    if (!(await this.deps.store.getConsultation(consultationId))) return this.deps.cloud.trashFile(file.id)
    const link = await this.deps.cloud.shareLink(file.id)
    await addAttachment(this.deps.store, consultationId, {
      fileId: file.id,
      name: file.name,
      size: file.size,
      mimeType: file.mimeType,
      link,
      source,
      addedAt: new Date().toISOString(),
    })
    notifyDataChanged()
    this.schedule()
  }

  /** Quita un adjunto: sale de la consulta y su archivo va a la papelera de Drive. */
  async detach(consultationId: string, fileId: string) {
    await removeAttachment(this.deps.store, consultationId, fileId)
    notifyDataChanged()
    this.schedule()
    await this.deps.cloud.trashFile(fileId).catch(() => {})
  }

  dismissNotice() {
    this.set({ notice: undefined })
  }

  disconnect() {
    this.deps.auth.disconnect()
    this.uploads.clear()
    this.set({
      email: null,
      phase: 'idle',
      error: undefined,
      tracking: false,
      reading: false,
      trackedAt: undefined,
    })
  }

  /**
   * Si el acceso venció, cualquier clic en un botón lo renueva (~1 s). También sin nada por subir:
   * el acceso hace falta para traer lo que se hizo en otro PC (#75).
   */
  private renewOnClick(e: MouseEvent) {
    const { auth } = this.deps
    if (!this.state.email || !navigator.onLine || auth.hasToken()) return
    if (!auth.ready() || Date.now() - this.lastRenew < RENEW_EVERY_MS) return
    if (!(e.target instanceof Element) || !e.target.closest('button, a')) return
    if ((e.target as Element).closest('[data-no-renew]')) return
    this.lastRenew = Date.now()
    auth.renew().then(
      () => this.schedule(0),
      () => {},
    )
  }
}

const BackupContext = createContext<BackupController | null>(null)
export const BackupProvider = BackupContext.Provider

export function useBackup() {
  return useContext(BackupContext)
}

const noop = () => () => {}
export function useBackupState(): BackupState {
  const c = useBackup()
  return useSyncExternalStore(c?.subscribe ?? noop, c?.getState ?? (() => OFF))
}
