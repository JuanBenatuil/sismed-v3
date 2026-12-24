import { useEffect, useRef, useState, type ReactNode } from 'react'
import type { PdfPhoto } from '../../application/reportPdf'
import type { Attachment, Consultation, Photo } from '../../domain/consultation'
import type { Patient } from '../../domain/patient'
import type { StoragePort } from '../../ports/StoragePort'
import { EMPTY_LETTERHEAD, type Letterhead } from '../../domain/letterhead'
import { activeDesign, type PdfDesign } from '../../domain/pdfDesign'
import { DEFAULT_MAIL, fillMail, mailFieldsIn, MAIL_LIMITS, mailValues } from '../../domain/mail'
import { isValidEmail, NEUTRAL_SALUTATION, type Salutation } from '../../domain/patient'
import { unfilledParts } from '../../domain/reportDoc'
import { suggestSalutation } from '../../domain/salutation'
import { setSalutation } from '../../application/patients'
import { composeMail, hasSignature } from '../../domain/mailSignature'
import { mailLogo } from '../images'
import { useBackup, useBackupState } from '../backup'
import { Attachments } from './Attachments'
import { ConfirmDialog } from './ConfirmDialog'
import { Icon } from './Icon'
import { PdfView } from './PdfView'
import { SalutationPicker } from './SalutationPicker'
import { focusInvalid } from '../focusInvalid'
import { formatDate, formatLongDate, formatMoment } from '../format'
import { isPending, useUploads } from '../uploads'
import { useProfiles } from '../profiles'
import { notifyDataChanged, useLoad, useStorage } from '../storage'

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
  onMissing: (chars: string[]) => void,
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
    onMissing,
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
  onReadyToFinish,
}: {
  patient: Patient
  consultation: Consultation
  photos: Photo[]
  /** true si el envío ya no está pendiente: enviado, en camino o sin cuenta para enviar. */
  onReadyToFinish?: (ready: boolean) => void
  /** Consulta terminada (#82): esto (fotos, adjuntos) y el correo, para enviarlo (otra vez) con el mensaje que se quiera (#112, #123). */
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
  const [result, setResult] = useState<{
    key: string
    url?: string
    blob?: Blob
    missing?: string[]
    error?: string
  }>()

  useEffect(() => {
    let alive = true
    let created: string | undefined
    const { patient, consultation, photos, letterhead, design, signature, backup } = inputs.current
    let missing: string[] | undefined
    makePdf(
      store,
      letterhead ?? EMPTY_LETTERHEAD,
      design,
      signature,
      patient,
      consultation,
      photos,
      (chars) => (missing = chars),
    )
      .then((blob) => {
        if (!alive) return
        if (readOnlyRef.current) void backup?.queueMissingPdf(consultation.id, blob)
        else void backup?.queuePdf(consultation.id, blob)
        created = URL.createObjectURL(blob)
        setResult({ key, url: created, blob, missing })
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
  /** Asunto y mensaje según el formato del médico, con los datos de esta consulta (#120). */
  const mail = fillMail(
    profile?.mail ?? DEFAULT_MAIL,
    mailValues(patient, consultation, letterhead ?? EMPTY_LETTERHEAD, {
      short: formatDate(consultation.date),
      long: formatLongDate(consultation.date),
    }),
  )

  const asksSalutation = mailFieldsIn(profile?.mail ?? DEFAULT_MAIL).some((f) => f.key === 'saludo')
  const chooseSalutation = async (value: Salutation | undefined) => {
    await setSalutation(store, patient.id, value)
    notifyDataChanged()
  }

  const signed =
    profile?.mail?.signature !== false &&
    hasSignature({ letterhead: letterhead ?? EMPTY_LETTERHEAD, hasLogo: Boolean(design.logo) })
  /** El correo que sale: el mensaje, la firma al pie (#126) y los enlaces de los adjuntos (#83). */
  const compose = async (text: string, attachments?: Attachment[]) => {
    if (!signed) return composeMail(text, undefined, attachments)
    const logo = await mailLogo(design)
    const mail = composeMail(
      text,
      { letterhead: letterhead ?? EMPTY_LETTERHEAD, colors: design.colors, logo },
      attachments,
    )
    return { ...mail, logo: mail.html && logo?.dataUrl }
  }

  return (
    <div className="split split--fill">
      <section className="card split__main pdf-preview">
        {url ? (
          <PdfView url={url} title="Vista previa del PDF" />
        ) : (
          <p className="muted" role="status" style={{ margin: 'auto' }}>
            {error || 'Generando el PDF…'}
          </p>
        )}
      </section>
      <aside className="split__side send-side">
        <SendCard
          patient={patient}
          consultation={consultation}
          photoCount={photos.length}
          pdf={current?.blob}
          fileName={fileName(patient, consultation)}
          mail={mail}
          onSalutation={asksSalutation ? chooseSalutation : undefined}
          signed={signed}
          compose={compose}
          notes={[
            ...(noLetterhead && !readOnly ? ['El PDF va sin membrete. Complétalo en Ajustes.'] : []),
            ...(current?.missing
              ? [
                  `El PDF no puede mostrar estos signos y los omite: ${current.missing.slice(0, 10).join(' ')}`,
                ]
              : []),
          ]}
          readOnly={readOnly}
          onReadyToFinish={onReadyToFinish}
          download={
            url ? (
              <a className="btn btn--secondary" href={url} download={fileName(patient, consultation)}>
                Descargar PDF
              </a>
            ) : (
              <button type="button" className="btn btn--secondary" disabled>
                Descargar PDF
              </button>
            )
          }
        />
      </aside>
    </div>
  )
}

/** Avisos antes de enviar, en este orden. */
const QUESTIONS = ['unfilled', 'uploading', 'noMedia'] as const
type Question = (typeof QUESTIONS)[number]

function SendCard({
  patient,
  consultation,
  photoCount,
  pdf,
  fileName,
  mail,
  onSalutation,
  signed,
  compose,
  notes,
  readOnly,
  download,
  onReadyToFinish,
}: {
  patient: Patient
  consultation: Consultation
  photoCount: number
  pdf?: Blob
  fileName: string
  mail: { subject: string; text: string }
  /** Solo si el formato del correo lleva el saludo: guarda el elegido en la ficha. */
  onSalutation?: (value: Salutation | undefined) => Promise<void>
  /** El correo lleva la firma al pie. */
  signed: boolean
  compose: (
    text: string,
    attachments?: Attachment[],
  ) => Promise<{ text: string; html?: string; logo?: string }>
  notes: string[]
  readOnly?: ReactNode
  download: ReactNode
  onReadyToFinish?: (ready: boolean) => void
}) {
  const backup = useBackup()
  const state = useBackupState()
  const [to, setTo] = useState(consultation.sentTo ?? patient.email ?? '')
  // Sin editar, asunto y mensaje siguen al formato y a la ficha.
  const [ownSubject, setSubject] = useState<string>()
  const [ownText, setText] = useState<string>()
  const subject = ownSubject ?? mail.subject
  const text = ownText ?? mail.text
  /** Elegir el saludo también lo cambia en un asunto o mensaje ya editados a mano. */
  const pickSalutation = (value: Salutation | undefined) => {
    const before = patient.salutation ?? NEUTRAL_SALUTATION
    const swap = (s: string | undefined) => s?.replace(before, value ?? NEUTRAL_SALUTATION)
    setSubject(swap)
    setText(swap)
    void onSalutation?.(value)
  }
  const [subjectError, setSubjectError] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [sentBefore] = useState(consultation.sentAt)
  // Se vuelve a leer al cambiar el estado del respaldo: ahí se sabe si el correo salió.
  const saved = useLoad(
    (s) => s.getConsultation(consultation.id),
    `${consultation.id}:${state.pending}:${state.phase}`,
  )
  const [queued, setQueued] = useState<{ error?: string }>()
  useEffect(() => {
    let alive = true
    backup?.pendingMail(consultation.id).then((m) => alive && setQueued(m))
    return () => {
      alive = false
    }
  }, [backup, consultation.id, state.pending, state.phase])

  const [ask, setAsk] = useState<Question>()
  const uploading = useUploads(backup?.uploads, consultation.id).some(isPending)
  const attachmentsRef = useRef<HTMLDivElement>(null)
  // Sin fotos en el informe ni adjuntos: antes de enviar, avisar por si falta un video.
  const noMedia = photoCount === 0 && (saved?.attachments?.length ?? 0) === 0

  const empty = !consultation.report?.trim()
  const unfilled = unfilledParts(consultation.report ?? '')

  const trySend = () => {
    if (!isValidEmail(to.trim())) {
      setError('Revisa el correo del paciente.')
      setTimeout(focusInvalid, 0)
      return
    }
    if (!subject.trim()) {
      setSubjectError('Escribe el asunto.')
      setTimeout(focusInvalid, 0)
      return
    }
    askNext()
  }
  /** Lo que falta preguntar antes de enviar, de a una ventana; sin nada pendiente, se envía. */
  const askNext = (answered?: Question) => {
    const pending: Record<Question, boolean> = {
      unfilled: !readOnly && (empty || unfilled.length > 0),
      uploading,
      noMedia: noMedia && !uploading && !readOnly,
    }
    const next = QUESTIONS.slice(answered ? QUESTIONS.indexOf(answered) + 1 : 0).find((q) => pending[q])
    if (next) return setAsk(next)
    send()
  }

  const send = () => {
    if (!pdf || !backup) return
    setAsk(undefined)
    const clean = to.trim()
    setError('')
    setBusy(true)
    // Los adjuntos van como enlaces a Drive: Gmail no deja mandar archivos grandes (#83).
    compose(text.slice(0, MAIL_LIMITS.text), saved?.attachments)
      .then((body) =>
        backup.queueMail(consultation.id, pdf, { to: clean, subject: subject.trim(), ...body, fileName }),
      )
      .then(() => backup.pendingMail(consultation.id))
      .then(setQueued)
      .finally(() => setBusy(false))
  }

  const status = !queued
    ? ''
    : !state.online
      ? 'En la bandeja de salida: se envía al volver internet.'
      : queued.error
        ? `No se pudo enviar (${queued.error}). Se reintenta solo. Si el correo está mal escrito, corrígelo y envíalo de nuevo.`
        : 'En la bandeja de salida: se envía en un momento.'
  /** Salió o va a salir solo: ya no queda nada que hacer con el correo. */
  const delivered = queued ? !state.online || !queued.error : Boolean(saved?.sentAt)

  const isSent = Boolean(saved?.sentAt && !queued)
  /** Se envió con esta pantalla abierta: solo entonces la confirmación entra animada (#116). */
  const justSent = isSent && saved?.sentAt !== sentBefore

  const connected = Boolean(backup && state.email)
  useEffect(() => onReadyToFinish?.(delivered || !connected), [onReadyToFinish, delivered, connected])
  return (
    <section className="card send-card">
      <div className="send-card__body stack">
        {readOnly}
        <h2 className="card__title">Enviar al paciente</h2>
        {notes.map((n) => (
          <p key={n} className="muted small" style={{ margin: 0 }}>
            {n}
          </p>
        ))}
        {!connected || !backup ? (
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
            {onSalutation && (
              <SalutationPicker
                value={patient.salutation}
                suggestion={suggestSalutation(patient.name)}
                onChange={pickSalutation}
              />
            )}
            {!readOnly && (
              <>
                <div ref={attachmentsRef}>
                  <Attachments
                    consultationId={consultation.id}
                    list={saved?.attachments ?? []}
                    pdfName={fileName}
                    uploads={backup.uploads}
                    onDetach={(fileId) => void backup.detach(consultation.id, fileId)}
                    disabled={state.online ? undefined : 'Para adjuntar archivos hace falta internet.'}
                  />
                </div>
              </>
            )}
            <div className="field">
              <label htmlFor="mail-subject">Asunto</label>
              <input
                id="mail-subject"
                value={subject}
                maxLength={MAIL_LIMITS.subject}
                aria-invalid={subjectError ? true : undefined}
                onChange={(e) => {
                  setSubject(e.target.value)
                  setSubjectError('')
                }}
              />
              {subjectError && <span className="field__hint field__hint--error">{subjectError}</span>}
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
              {signed && (
                <span className="field__hint">
                  Al final va tu firma, con el logo y tus datos de contacto.
                </span>
              )}
            </div>
          </>
        )}
      </div>
      {/* Siempre a la vista, aunque lo de arriba se desplace (#112). */}
      <div className="send-card__foot">
        {isSent && saved?.sentAt && (
          <p className={justSent ? 'sent just-sent' : 'sent'} role="status">
            <Icon name="check" />
            <span>
              <strong className="truncate" title={saved.sentTo}>
                Enviado a {saved.sentTo}
              </strong>
              <span className="small">{formatMoment(saved.sentAt)}</span>
            </span>
          </p>
        )}
        {connected && status && (
          <p
            className={queued?.error ? 'status status--warn' : 'muted small'}
            role="status"
            style={{ margin: 0 }}
          >
            {status}
          </p>
        )}
        <div className="send-card__buttons">
          {connected && (
            <button
              type="button"
              className={delivered ? 'btn btn--secondary' : 'btn'}
              data-no-renew
              disabled={!pdf || busy}
              onClick={trySend}
            >
              {saved?.sentAt && !queued ? 'Enviar de nuevo' : 'Enviar por correo'}
            </button>
          )}
          {download}
        </div>
      </div>
      {ask === 'unfilled' && (
        <ConfirmDialog
          title={empty ? 'El informe está sin escribir' : 'El informe tiene partes sin completar'}
          warning
          cancelLabel="Volver a revisar"
          confirmLabel="Enviar así"
          onCancel={() => setAsk(undefined)}
          onConfirm={() => askNext('unfilled')}
        >
          <p className="muted">
            {empty
              ? 'El PDF saldría sin ningún texto en la descripción.'
              : `Quedó sin escribir: ${unfilled.slice(0, 4).join(', ')}${
                  unfilled.length > 4 ? ` y ${unfilled.length - 4} más` : ''
                }. En el PDF se ve el espacio vacío.`}
          </p>
        </ConfirmDialog>
      )}
      {ask === 'uploading' && (
        <ConfirmDialog
          warning
          title="Todavía se está subiendo un adjunto"
          cancelLabel="Esperar"
          confirmLabel="Enviar sin ese adjunto"
          onCancel={() => setAsk(undefined)}
          onConfirm={() => askNext('uploading')}
        >
          <p className="muted">Si envías ahora, el correo sale sin ese archivo.</p>
        </ConfirmDialog>
      )}
      {ask === 'noMedia' && noMedia && (
        <ConfirmDialog
          title="¿Falta adjuntar un video?"
          cancelLabel="Adjuntar video"
          confirmLabel="Enviar sin adjuntos"
          onCancel={() => {
            setAsk(undefined)
            attachmentsRef.current?.scrollIntoView?.({ block: 'center' })
          }}
          onConfirm={send}
        >
          <p className="muted">
            Este informe no lleva fotos ni adjuntos. ¿Necesitas adjuntar un video antes de enviarlo?
          </p>
        </ConfirmDialog>
      )}
    </section>
  )
}
