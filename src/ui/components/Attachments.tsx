import { useEffect, useRef, useState } from 'react'
import { CONSULTATION_LIMITS, formatSize, type Attachment } from '../../domain/consultation'
import { compressVideo, isVideo } from '../../adapters/video/compress'
import type { UploadedFile, UploadStatus } from '../../ports/CloudPort'

/** Lo que el componente necesita del respaldo (BackupController). Así se prueba con uno falso. */
export interface AttachmentsApi {
  openUpload(consultationId: string, name: string): Promise<string>
  uploadStatus(sessionUrl: string): Promise<UploadStatus>
  uploadFile(sessionUrl: string, file: Blob, onProgress?: (sent: number) => void): Promise<UploadedFile>
  attach(consultationId: string, file: UploadedFile, source: 'celular' | 'archivo'): Promise<void>
  detach(consultationId: string, fileId: string): Promise<void>
}

/** Cada cuánto el PC pregunta a Drive cuánto llegó del celular. */
export const POLL_MS = 1500

/** Página mínima que abre el celular al leer el QR (`subir.html`, #83). */
export function phoneLink(sessionUrl: string, base = document.baseURI) {
  return new URL(`subir.html#${encodeURIComponent(sessionUrl)}`, base).href
}

function hhmm(d = new Date()) {
  return `${String(d.getHours()).padStart(2, '0')}.${String(d.getMinutes()).padStart(2, '0')}`
}

const errorText = (e: unknown) =>
  e instanceof Error && e.message ? e.message : 'No se pudo conectar con Drive. Revisa internet.'

/**
 * Adjuntos del correo (#83): el video del celular por QR (lo principal) u otro archivo de este PC.
 * Todo queda en el Drive del médico y el correo lleva los enlaces (Gmail limita el tamaño).
 */
export function Attachments({
  consultationId,
  list,
  pdfName,
  api,
  disabled,
}: {
  consultationId: string
  list: Attachment[]
  pdfName: string
  api: AttachmentsApi
  /** Sin cuenta o sin internet no se puede subir. */
  disabled?: string
}) {
  const [phone, setPhone] = useState<{ url?: string; error?: string }>()
  const [local, setLocal] = useState<{ name: string; sent: number; total: number; preparing?: number }>()
  const [error, setError] = useState('')
  const full = list.length >= CONSULTATION_LIMITS.attachments

  const openPhone = async () => {
    setError('')
    setPhone({})
    try {
      setPhone({ url: await api.openUpload(consultationId, `Video del celular ${hhmm()}`) })
    } catch (e) {
      setPhone({ error: errorText(e) })
    }
  }

  const sendFile = async (file: File) => {
    setError('')
    if (file.size > CONSULTATION_LIMITS.attachmentBytes) return setError('El archivo es demasiado grande.')
    const name = file.name.slice(0, 120) || 'Archivo'
    setLocal({ name, sent: 0, total: file.size })
    try {
      let body: Blob = file
      if (isVideo(file)) {
        // Se comprime antes de subir: pesa mucho menos y cuesta menos subirlo a Drive.
        setLocal({ name, sent: 0, total: file.size, preparing: 0 })
        body = (await compressVideo(file, (f) => setLocal({ name, sent: 0, total: file.size, preparing: f })))
          .blob
      }
      const total = body.size
      setLocal({ name, sent: 0, total })
      const url = await api.openUpload(consultationId, name)
      const done = await api.uploadFile(url, body, (sent) => setLocal({ name, sent, total }))
      await api.attach(consultationId, done, 'archivo')
    } catch (e) {
      setError(errorText(e))
    } finally {
      setLocal(undefined)
    }
  }

  return (
    <div className="field attachments">
      <span>Adjuntos</span>
      <ul className="attachments__list">
        <li className="attachments__item">
          <span className="truncate" title={pdfName}>
            {pdfName}
          </span>
          <span className="muted small">PDF</span>
        </li>
        {list.map((a) => (
          <li key={a.fileId} className="attachments__item">
            <a className="truncate" href={a.link} target="_blank" rel="noopener noreferrer" title={a.name}>
              {a.name}
            </a>
            <span className="muted small">{formatSize(a.size)}</span>
            <button
              type="button"
              className="link small"
              aria-label={`Quitar ${a.name}`}
              onClick={() => void api.detach(consultationId, a.fileId)}
            >
              Quitar
            </button>
          </li>
        ))}
        {local && (
          <li className="attachments__item" role="status">
            <span className="truncate" title={local.name}>
              {local.name}
            </span>
            <span className="muted small">
              {local.preparing !== undefined
                ? `Preparando ${Math.floor(local.preparing * 100)} %`
                : local.total
                  ? `${Math.floor((local.sent / local.total) * 100)} %`
                  : 'Subiendo…'}
            </span>
          </li>
        )}
      </ul>
      {error && <span className="field__hint field__hint--error">{error}</span>}
      {disabled ? (
        <span className="muted small">{disabled}</span>
      ) : (
        <div className="attachments__add">
          <button
            type="button"
            className="btn btn--secondary"
            data-no-renew
            disabled={full || Boolean(local)}
            onClick={() => void openPhone()}
          >
            Subir video desde el celular
          </button>
          <label className={full || local ? 'link small is-disabled' : 'link small'}>
            u otro archivo
            <input
              type="file"
              className="sr-only"
              disabled={full || Boolean(local)}
              onChange={(e) => {
                const f = e.target.files?.[0]
                e.target.value = ''
                if (f) void sendFile(f)
              }}
            />
          </label>
        </div>
      )}
      {list.length > 0 && (
        <span className="muted small">Los adjuntos van como enlace al final del mensaje.</span>
      )}
      {phone && (
        <PhoneUpload
          url={phone.url}
          error={phone.error}
          api={api}
          consultationId={consultationId}
          onClose={() => setPhone(undefined)}
        />
      )}
    </div>
  )
}

/** QR a pantalla completa y el avance de lo que sube el celular. */
function PhoneUpload({
  url,
  error,
  api,
  consultationId,
  onClose,
}: {
  url?: string
  error?: string
  api: AttachmentsApi
  consultationId: string
  onClose: () => void
}) {
  const [qr, setQr] = useState<string>()
  const [state, setState] = useState<
    { phase: 'waiting' } | { phase: 'receiving'; received: number } | { phase: 'done'; file: UploadedFile }
  >({ phase: 'waiting' })
  const [problem, setProblem] = useState('')
  const closeRef = useRef<HTMLButtonElement>(null)

  useEffect(() => closeRef.current?.focus(), [])
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  // El QR se dibuja con `qrcode`, que se carga solo al abrir esta ventana.
  useEffect(() => {
    if (!url) return
    let alive = true
    void import('qrcode')
      .then((m) => m.toDataURL(phoneLink(url), { width: 560, margin: 2, errorCorrectionLevel: 'L' }))
      .then((d) => alive && setQr(d))
      .catch(() => alive && setProblem('No se pudo dibujar el QR.'))
    return () => {
      alive = false
    }
  }, [url])

  // Mientras el celular sube, el PC pregunta a Drive cuánto llegó.
  useEffect(() => {
    if (!url) return
    let alive = true
    let timer: ReturnType<typeof setTimeout>
    const tick = async () => {
      try {
        const s = await api.uploadStatus(url)
        if (!alive) return
        if (s.state === 'expired') return setProblem('El enlace venció. Cierra y abre un QR nuevo.')
        if (s.state === 'done') {
          await api.attach(consultationId, s.file, 'celular')
          if (alive) setState({ phase: 'done', file: s.file })
          return
        }
        setProblem('')
        setState(s.received > 0 ? { phase: 'receiving', received: s.received } : { phase: 'waiting' })
      } catch {
        if (alive) setProblem('Sin respuesta de Drive. Se sigue intentando…')
      }
      if (alive) timer = setTimeout(() => void tick(), POLL_MS)
    }
    timer = setTimeout(() => void tick(), POLL_MS)
    return () => {
      alive = false
      clearTimeout(timer)
    }
  }, [url, api, consultationId])

  const status =
    error ||
    (state.phase === 'done'
      ? `Listo: llegó ${state.file.name}${state.file.size ? ` (${formatSize(state.file.size)})` : ''}.`
      : state.phase === 'receiving'
        ? `Recibiendo el video: ${formatSize(state.received)}…`
        : url
          ? 'Esperando el celular…'
          : 'Preparando el enlace…')

  return (
    <div className="qr-screen" role="dialog" aria-modal="true" aria-labelledby="qr-title">
      <div className="qr-screen__body">
        <h2 id="qr-title" className="qr-screen__title">
          {state.phase === 'done' ? 'Video recibido' : 'Escanea con la cámara del celular'}
        </h2>
        {state.phase !== 'done' && !error && (
          <p className="muted qr-screen__help">
            Se abre una página para elegir o grabar el video. No hay que instalar nada.
          </p>
        )}
        {state.phase !== 'done' && !error && (
          <div className="qr-screen__code">
            {qr ? <img src={qr} alt="Código QR para subir el video" /> : <span className="muted">…</span>}
          </div>
        )}
        <p
          className={error ? 'field__hint field__hint--error qr-screen__status' : 'qr-screen__status'}
          role="status"
        >
          {status}
        </p>
        {problem && <p className="muted small">{problem}</p>}
        <button
          ref={closeRef}
          type="button"
          className={state.phase === 'done' ? 'btn' : 'btn btn--secondary'}
          onClick={onClose}
        >
          {state.phase === 'done' ? 'Volver al envío' : 'Cerrar'}
        </button>
      </div>
    </div>
  )
}
