import { useEffect, useRef, useState, type ReactNode } from 'react'
import type { PdfPhoto } from '../../application/reportPdf'
import { attachmentsText, type Consultation, type Photo } from '../../domain/consultation'
import type { Patient } from '../../domain/patient'
import type { StoragePort } from '../../ports/StoragePort'
import { EMPTY_LETTERHEAD, type Letterhead } from '../../domain/letterhead'
import { activeDesign, type PdfDesign } from '../../domain/pdfDesign'
import { MAIL_LIMITS, reportMessage, reportSubject } from '../../domain/mail'
import { isValidEmail } from '../../domain/patient'
import { useBackup, useBackupState } from '../backup'
import { Attachments } from './Attachments'
import { formatDate } from '../format'
import { useProfiles } from '../profiles'
import { useLoad, useStorage } from '../storage'

/** JPEG y PNG van directo al PDF; otros formatos (webp, etc.) se pasan a JPEG. */
async function toPdfPhoto(blob: Blob, label?: string): Promise<PdfPhoto> {
  if (blob.type === 'image/jpeg' || blob.type === 'image/png') {
    return {
      bytes: new Uint8Array(await blob.arrayBuffer()),
      format: blob.type === 'image/png' ? 'png' : 'jpg',
      label,
    }
  }
  const bitmap = await createImageBitmap(blob)
  const canvas = document.createElement('canvas')
  canvas.width = bitmap.width
  canvas.height = bitmap.height
  canvas.getContext('2d')!.drawImage(bitmap, 0, 0)
  const jpeg = await new Promise<Blob>((ok, fail) =>
    canvas.toBlob((b) => (b ? ok(b) : fail(new Error('No se pudo convertir la foto'))), 'image/jpeg', 0.9),
  )
  return { bytes: new Uint8Array(await jpeg.arrayBuffer()), format: 'jpg', label }
}

async function makePdf(
  store: StoragePort,
  letterhead: Letterhead,
  design: PdfDesign,
  signature: string | undefined,
  patient: Patient,
  consultation: Consultation,
  photos: Photo[],
) {
  const pdfPhotos: PdfPhoto[] = []
  for (const p of photos) {
    const blob = await store.getPhotoImage(p.id)
    if (blob) pdfPhotos.push(await toPdfPhoto(blob, p.label))
  }
  // pdf-lib se carga solo al llegar a este paso, para no pesar en el arranque.
  const { buildReportPdf } = await import('../../application/reportPdf')
  const bytes = await buildReportPdf({
    letterhead,
    design,
    signature,
    patient,
    consultation,
    photos: pdfPhotos,
  })
  return new Blob([bytes as BlobPart], { type: 'application/pdf' })
}

/** Nombre de archivo sin caracteres que Windows no acepta. */
function fileName(patient: Patient, consultation: Consultation) {
  const base = `Informe ${consultation.kind} ${patient.name} ${consultation.date}`
  return `${base
    .replace(/[\\/:*?"<>|]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 120)}.pdf`
}

export function PdfStep({
  patient,
  consultation,
  photos,
  readOnly,
}: {
  patient: Patient
  consultation: Consultation
  photos: Photo[]
  /** Consulta terminada (#82): en vez del correo, esto (fotos, adjuntos) y la descarga. */
  readOnly?: ReactNode
}) {
  const store = useStorage()
  const backup = useBackup()
  const profile = useProfiles().active
  const letterhead = profile?.letterhead
  const design = activeDesign(profile?.designs, profile?.designId)
  const signature = profile?.signature
  const noLetterhead = !letterhead?.name
  const photoKey = photos.map((p) => `${p.id}:${p.label ?? ''}`).join(',')
  const key = [
    JSON.stringify(letterhead ?? {}),
    JSON.stringify({ ...design, logo: design.logo?.length }),
    `${signature?.length ?? 0}:${signature?.slice(-40) ?? ''}`,
    consultation.reason ?? '',
    patient.id,
    consultation.kind,
    consultation.date,
    consultation.report,
    photoKey,
  ].join('|')
  const inputs = useRef({ patient, consultation, photos, letterhead, design, signature, backup })
  useEffect(() => {
    inputs.current = { patient, consultation, photos, letterhead, design, signature, backup }
  })
  const readOnlyRef = useRef(Boolean(readOnly))
  const [result, setResult] = useState<{ key: string; url?: string; blob?: Blob; error?: string }>()

  useEffect(() => {
    let alive = true
    let created: string | undefined
    const { patient, consultation, photos, letterhead, design, signature, backup } = inputs.current
    makePdf(store, letterhead ?? EMPTY_LETTERHEAD, design, signature, patient, consultation, photos)
      .then((blob) => {
        if (!alive) return
        if (!readOnlyRef.current) void backup?.queuePdf(consultation.id, blob)
        created = URL.createObjectURL(blob)
        setResult({ key, url: created, blob })
      })
      .catch(
        () =>
          alive &&
          setResult({
            key,
            error: 'No se pudo generar el PDF. Revisa las fotos elegidas e inténtalo de nuevo.',
          }),
      )
    return () => {
      alive = false
      if (created) URL.revokeObjectURL(created)
    }
  }, [store, key])

  const current = result?.key === key ? result : undefined
  const url = current?.url
  const error = current?.error
  const doctor = letterhead?.name || ''

  return (
    <div className="split split--fill">
      <section className="card split__main pdf-preview">
        {url ? (
          <iframe className="pdf-preview__frame" src={url} title="Vista previa del PDF" />
        ) : (
          <p className="muted" role="status" style={{ margin: 'auto' }}>
            {error || 'Generando el PDF…'}
          </p>
        )}
      </section>
      <aside className="split__side stack">
        {readOnly ? (
          <section className="card stack finished-side">
            {readOnly}
            {url ? (
              <a className="btn btn--secondary" href={url} download={fileName(patient, consultation)}>
                Descargar PDF
              </a>
            ) : (
              <button type="button" className="btn btn--secondary" disabled>
                Descargar PDF
              </button>
            )}
          </section>
        ) : (
          <SendCard
            patient={patient}
            consultation={consultation}
            photoCount={photos.length}
            pdf={current?.blob}
            fileName={fileName(patient, consultation)}
            doctor={doctor}
            note={noLetterhead ? 'El PDF va sin membrete. Complétalo en Ajustes.' : ''}
            pdfActions={
              <div className="actions actions--tight">
                {url ? (
                  <a
                    className="btn btn--secondary btn--sm"
                    href={url}
                    download={fileName(patient, consultation)}
                  >
                    Descargar PDF
                  </a>
                ) : (
                  <button type="button" className="btn btn--secondary btn--sm" disabled>
                    Descargar PDF
                  </button>
                )}
              </div>
            }
          />
        )}
      </aside>
    </div>
  )
}

function SendCard({
  patient,
  consultation,
  photoCount,
  pdf,
  fileName,
  doctor,
  note,
  pdfActions,
}: {
  patient: Patient
  consultation: Consultation
  photoCount: number
  pdf?: Blob
  fileName: string
  doctor: string
  note: string
  pdfActions: ReactNode
}) {
  const backup = useBackup()
  const state = useBackupState()
  const dateLabel = formatDate(consultation.date)
  const [to, setTo] = useState(patient.email ?? '')
  const [text, setText] = useState(() => reportMessage(patient.name, consultation.kind, dateLabel, doctor))
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  // Se vuelve a leer al cambiar el estado del respaldo: ahí se sabe si el correo salió.
  const saved = useLoad(
    (s) => s.getConsultation(consultation.id),
    `${consultation.id}:${state.pending}:${state.phase}`,
  )
  const [queued, setQueued] = useState(false)
  useEffect(() => {
    let alive = true
    backup?.pendingMail(consultation.id).then((m) => alive && setQueued(Boolean(m)))
    return () => {
      alive = false
    }
  }, [backup, consultation.id, state.pending, state.phase])

  const [askNoMedia, setAskNoMedia] = useState(false)
  const attachmentsRef = useRef<HTMLDivElement>(null)
  // Sin fotos en el informe ni adjuntos: antes de enviar, avisar por si falta un video.
  const noMedia = photoCount === 0 && (saved?.attachments?.length ?? 0) === 0

  const trySend = () => {
    if (noMedia && !askNoMedia) return setAskNoMedia(true)
    send()
  }

  const send = () => {
    if (!pdf || !backup) return
    setAskNoMedia(false)
    const clean = to.trim()
    if (!isValidEmail(clean)) return setError('Revisa el correo del paciente.')
    setError('')
    setBusy(true)
    backup
      .queueMail(consultation.id, pdf, {
        to: clean,
        subject: reportSubject(consultation.kind, dateLabel),
        // Los adjuntos van como enlaces a Drive: Gmail no deja mandar archivos grandes (#83).
        text: text.slice(0, MAIL_LIMITS.text) + attachmentsText(saved?.attachments),
        fileName,
      })
      .then(() => backup.pendingMail(consultation.id))
      .then((m) => setQueued(Boolean(m)))
      .finally(() => setBusy(false))
  }

  const status = queued
    ? !state.online
      ? 'En la bandeja de salida: se envía al volver internet.'
      : state.phase === 'error'
        ? `No se pudo enviar (${state.error ?? 'error de Gmail'}). Se reintenta solo.`
        : 'En la bandeja de salida: se envía en un momento.'
    : saved?.sentAt
      ? `Enviado a ${saved.sentTo} el ${formatDate(saved.sentAt)}.`
      : ''

  return (
    <section className="card stack">
      <h2 className="card__title">Enviar al paciente</h2>
      {note && (
        <p className="muted small" style={{ margin: 0 }}>
          {note}
        </p>
      )}
      {!backup || !state.email ? (
        <p className="muted small" style={{ margin: 0 }}>
          Para enviar por correo, conecta la cuenta Google en Ajustes.
        </p>
      ) : (
        <>
          <div className="field">
            <label htmlFor="mail-to">Correo del paciente</label>
            <input
              id="mail-to"
              type="email"
              value={to}
              maxLength={MAIL_LIMITS.to}
              aria-invalid={error ? true : undefined}
              onChange={(e) => {
                setTo(e.target.value)
                setError('')
              }}
            />
            {error && <span className="field__hint field__hint--error">{error}</span>}
          </div>
          <div className="field">
            <label htmlFor="mail-text">Mensaje</label>
            <textarea
              id="mail-text"
              className="mail-text"
              rows={6}
              value={text}
              maxLength={MAIL_LIMITS.text}
              onChange={(e) => setText(e.target.value)}
            />
          </div>
          <div ref={attachmentsRef}>
            <Attachments
              consultationId={consultation.id}
              list={saved?.attachments ?? []}
              pdfName={fileName}
              api={backup}
              disabled={state.online ? undefined : 'Para adjuntar archivos hace falta internet.'}
            />
          </div>
          {status && (
            <p
              className={state.phase === 'error' && queued ? 'status status--warn' : 'muted small'}
              role="status"
              style={{ margin: 0 }}
            >
              {status}
            </p>
          )}
          {askNoMedia && noMedia && (
            <div className="status status--warn" role="alert">
              <p style={{ margin: 0 }}>
                Este informe no lleva fotos ni adjuntos. ¿Necesitas adjuntar un video antes de enviarlo?
              </p>
              <div className="actions actions--tight">
                <button
                  type="button"
                  className="btn btn--secondary btn--sm"
                  onClick={() => {
                    setAskNoMedia(false)
                    attachmentsRef.current?.scrollIntoView?.({ block: 'center' })
                  }}
                >
                  Adjuntar video
                </button>
                <button type="button" className="btn btn--sm" data-no-renew onClick={send}>
                  Enviar sin adjuntos
                </button>
              </div>
            </div>
          )}
          <button type="button" className="btn" data-no-renew disabled={!pdf || busy} onClick={trySend}>
            {saved?.sentAt && !queued ? 'Enviar de nuevo' : 'Enviar por correo'}
          </button>
        </>
      )}
      {pdfActions}
    </section>
  )
}
