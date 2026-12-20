import { useEffect, useRef, useState } from 'react'
import type { PdfPhoto } from '../../application/reportPdf'
import type { Consultation, Photo } from '../../domain/consultation'
import type { Patient } from '../../domain/patient'
import type { StoragePort } from '../../ports/StoragePort'
import { EMPTY_LETTERHEAD, type Letterhead } from '../../domain/letterhead'
import { useBackup } from '../backup'
import { useProfiles } from '../profiles'
import { useStorage } from '../storage'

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
  onBack,
}: {
  patient: Patient
  consultation: Consultation
  photos: Photo[]
  onBack: () => void
}) {
  const store = useStorage()
  const backup = useBackup()
  const letterhead = useProfiles().active?.letterhead
  const noLetterhead = !letterhead?.name
  const photoKey = photos.map((p) => `${p.id}:${p.label ?? ''}`).join(',')
  const key = [
    JSON.stringify(letterhead ?? {}),
    patient.id,
    consultation.kind,
    consultation.date,
    consultation.report,
    photoKey,
  ].join('|')
  const inputs = useRef({ patient, consultation, photos, letterhead, backup })
  useEffect(() => {
    inputs.current = { patient, consultation, photos, letterhead, backup }
  })
  const [result, setResult] = useState<{ key: string; url?: string; error?: string }>()

  useEffect(() => {
    let alive = true
    let created: string | undefined
    const { patient, consultation, photos, letterhead, backup } = inputs.current
    makePdf(store, letterhead ?? EMPTY_LETTERHEAD, patient, consultation, photos)
      .then((blob) => {
        if (!alive) return
        void backup?.queuePdf(consultation.id, blob)
        created = URL.createObjectURL(blob)
        setResult({ key, url: created })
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
        <section className="card stack">
          <h2 className="card__title">PDF del informe</h2>
          {noLetterhead && (
            <p className="muted small" style={{ margin: 0 }}>
              El PDF va sin membrete. Complétalo en Ajustes.
            </p>
          )}
          <p className="muted small" style={{ margin: 0 }}>
            El envío por correo al paciente llega cuando se conecte la cuenta Google.
          </p>
          {url ? (
            <a className="btn" href={url} download={fileName(patient, consultation)}>
              Descargar PDF
            </a>
          ) : (
            <button type="button" className="btn" disabled>
              Descargar PDF
            </button>
          )}
          <button type="button" className="btn btn--secondary" onClick={onBack}>
            Volver al informe
          </button>
        </section>
      </aside>
    </div>
  )
}
