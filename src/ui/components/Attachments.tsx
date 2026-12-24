import { useEffect, useState } from 'react'
import { CONSULTATION_LIMITS, formatSize, type Attachment } from '../../domain/consultation'
import { isPending, useUploads, type Upload, type Uploads } from '../uploads'
import { useModal } from '../useModal'
import { useOnline } from '../useOnline'

/** Página mínima que abre el celular al leer el QR (`subir.html`, #83). */
export function phoneLink(sessionUrl: string, base = document.baseURI) {
  return new URL(`subir.html#${encodeURIComponent(sessionUrl)}`, base).href
}

/** "Recibiendo 12 MB", "45 %", "Esperando el celular…" */
function progress(u: Upload, online: boolean) {
  if (u.phase === 'failed') return 'No llegó'
  if (u.phase === 'preparing') return `Preparando ${Math.floor(u.sent * 100)} %`
  if (!online) return 'Falta internet'
  if (u.source === 'archivo') return u.total ? `${Math.floor((u.sent / u.total) * 100)} %` : 'Subiendo…'
  return u.phase === 'sending' ? `Recibiendo ${formatSize(u.sent)}` : 'Esperando el celular…'
}

/**
 * Adjuntos del correo (#83): el video del celular por QR (lo principal) u otro archivo de este PC.
 * Todo queda en el Drive del médico y el correo lleva los enlaces (Gmail limita el tamaño).
 */
export function Attachments({
  consultationId,
  list,
  pdfName,
  uploads,
  onDetach,
  disabled,
}: {
  consultationId: string
  list: Attachment[]
  pdfName: string
  uploads: Uploads
  onDetach: (fileId: string) => void
  /** Sin cuenta o sin internet no se puede subir. */
  disabled?: string
}) {
  const [qrId, setQrId] = useState<string>()
  const [error, setError] = useState('')
  const mine = useUploads(uploads, consultationId)
  const online = useOnline()
  const qr = mine.find((u) => u.id === qrId)
  // Mientras el QR está abierto, el avance se ve ahí. Al cerrarlo sigue en la lista.
  const rows = mine.filter((u) => u.id !== qrId && u.phase !== 'done')
  const full = list.length + mine.filter(isPending).length >= CONSULTATION_LIMITS.attachments
  const busy = mine.some((u) => u.source === 'archivo' && isPending(u))

  const sendFile = (file: File) => {
    setError('')
    if (file.size > CONSULTATION_LIMITS.attachmentBytes) return setError('El archivo es demasiado grande.')
    void uploads.sendFile(consultationId, file)
  }
  const closeQr = () => {
    // Listo o fallido ya no hay nada que esperar; si no, el video se sigue recibiendo.
    if (qr && !isPending(qr)) uploads.remove(qr.id)
    setQrId(undefined)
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
              onClick={() => onDetach(a.fileId)}
            >
              Quitar
            </button>
          </li>
        ))}
        {rows.map((u) => (
          <li key={u.id} className="attachments__item">
            <span className="truncate" title={u.name}>
              {u.name}
            </span>
            <span
              className={u.phase === 'failed' ? 'status status--warn small' : 'muted small'}
              role="status"
              title={u.problem}
            >
              {progress(u, online)}
            </span>
            {(u.source === 'celular' || u.phase === 'failed') && (
              <button
                type="button"
                className="link small"
                aria-label={`${u.phase === 'failed' ? 'Quitar' : 'Cancelar'} ${u.name}`}
                onClick={() => uploads.remove(u.id)}
              >
                {u.phase === 'failed' ? 'Quitar' : 'Cancelar'}
              </button>
            )}
          </li>
        ))}
      </ul>
      {error && <span className="field__hint field__hint--error">{error}</span>}
      {rows.map(
        (u) =>
          u.problem && (
            <span key={u.id} className="field__hint field__hint--error">
              {u.problem}
            </span>
          ),
      )}
      {disabled ? (
        <span className="muted small">{disabled}</span>
      ) : (
        <div className="attachments__add">
          <button
            type="button"
            className="btn btn--secondary"
            data-no-renew
            disabled={full || busy}
            onClick={() => {
              setError('')
              setQrId(uploads.startPhone(consultationId))
            }}
          >
            Subir video desde el celular
          </button>
          <label className={full || busy ? 'link small is-disabled' : 'link small'}>
            u otro archivo
            <input
              type="file"
              className="sr-only"
              disabled={full || busy}
              onChange={(e) => {
                const f = e.target.files?.[0]
                e.target.value = ''
                if (f) sendFile(f)
              }}
            />
          </label>
        </div>
      )}
      {list.length > 0 && (
        <span className="muted small">Los adjuntos van como enlace al final del mensaje.</span>
      )}
      {qr && <PhoneUpload upload={qr} onClose={closeQr} />}
    </div>
  )
}

/** QR a pantalla completa y el avance de lo que sube el celular. */
function PhoneUpload({ upload: u, onClose }: { upload: Upload; onClose: () => void }) {
  const { url } = u
  const [qr, setQr] = useState<string>()
  const [noQr, setNoQr] = useState(false)
  const ref = useModal<HTMLDivElement>(onClose)
  const online = useOnline()

  // El QR se dibuja con `qrcode`, que se carga solo al abrir esta ventana.
  useEffect(() => {
    if (!url) return
    let alive = true
    void import('qrcode')
      .then((m) => m.toDataURL(phoneLink(url), { width: 560, margin: 2, errorCorrectionLevel: 'L' }))
      .then((d) => alive && setQr(d))
      .catch(() => alive && setNoQr(true))
    return () => {
      alive = false
    }
  }, [url])

  const done = u.phase === 'done'
  const failed = u.phase === 'failed'
  const status = failed
    ? u.problem
    : done
      ? `Listo: llegó ${u.name}${u.file?.size ? ` (${formatSize(u.file.size)})` : ''}.`
      : !online
        ? 'Falta internet en este computador. Al volver se sigue recibiendo solo.'
        : u.phase === 'sending'
          ? `Recibiendo el video: ${formatSize(u.sent)}…`
          : url
            ? 'Esperando el celular…'
            : 'Preparando el enlace…'
  const problem = noQr ? 'No se pudo dibujar el QR.' : failed || !online ? undefined : u.problem

  return (
    <div ref={ref} className="qr-screen" role="dialog" aria-modal="true" aria-labelledby="qr-title">
      <div className="qr-screen__body">
        <h2 id="qr-title" className="qr-screen__title">
          {done ? 'Video recibido' : 'Escanea con la cámara del celular'}
        </h2>
        {!done && !failed && (
          <p className="muted qr-screen__help">
            Se abre una página para elegir o grabar el video. No hay que instalar nada.
          </p>
        )}
        {!done && !failed && (
          <div className="qr-screen__code">
            {qr ? <img src={qr} alt="Código QR para subir el video" /> : <span className="muted">…</span>}
          </div>
        )}
        <p
          className={failed ? 'field__hint field__hint--error qr-screen__status' : 'qr-screen__status'}
          role="status"
        >
          {status}
        </p>
        {!done && !failed && (
          <p className="muted small">Si cierras esta ventana, el video se sigue recibiendo.</p>
        )}
        {problem && <p className="muted small">{problem}</p>}
        <button
          data-autofocus
          type="button"
          className={done ? 'btn' : 'btn btn--secondary'}
          onClick={onClose}
        >
          {done ? 'Volver al envío' : 'Cerrar'}
        </button>
      </div>
    </div>
  )
}
