import { useEffect, useRef, useState } from 'react'
import type { PdfPhoto } from '../../application/reportPdf'
import type { Letterhead } from '../../domain/letterhead'
import {
  cleanDesign,
  DEFAULT_LABELS,
  DESIGN_LIMITS,
  HEADER_STYLES,
  LOGO_MAX_CHARS,
  type HeaderStyle,
  type PdfDesign,
} from '../../domain/pdfDesign'
import { imageToDataUrl } from '../images'

const HEADER_LABEL: Record<HeaderStyle, string> = {
  claro: 'Claro (logo a la izquierda)',
  franja: 'Franja de color',
  centrado: 'Centrado',
}

const COLORS: { key: keyof PdfDesign['colors']; label: string }[] = [
  { key: 'primary', label: 'Color principal' },
  { key: 'accent', label: 'Color de acento' },
  { key: 'onPrimary', label: 'Texto en la franja' },
]

/** Informe de ejemplo para la vista previa: datos inventados, nunca de un paciente. */
const SAMPLE_REPORT = `**Nariz:** septum central, mucosa rosada, fosas permeables.
**Rinofaringe:** libre, sin lesiones.
**Laringe:** cuerdas vocales simétricas, móviles, cierre glótico completo.

## Conclusión
1. Estudio dentro de límites normales.

## Sugerencias
1. Control en 6 meses.`

/** Fotos de relleno dibujadas en el momento (círculos oscuros como los de un endoscopio). */
async function samplePhotos(): Promise<PdfPhoto[]> {
  const out: PdfPhoto[] = []
  for (let i = 0; i < 3; i++) {
    const c = document.createElement('canvas')
    c.width = 240
    c.height = 240
    const ctx = c.getContext('2d')
    if (!ctx) return []
    ctx.fillStyle = '#111111'
    ctx.fillRect(0, 0, 240, 240)
    ctx.fillStyle = ['#8c4a4a', '#9a5b55', '#7d4444'][i]
    ctx.beginPath()
    ctx.arc(120, 120, 108, 0, Math.PI * 2)
    ctx.fill()
    const blob = await new Promise<Blob | null>((ok) => c.toBlob(ok, 'image/jpeg', 0.8))
    if (!blob) return []
    out.push({ bytes: new Uint8Array(await blob.arrayBuffer()), format: 'jpg' })
  }
  return out
}

/** Crear o editar un diseño del PDF dentro de la app (#57), con vista previa en vivo. */
export function DesignEditor({
  initial,
  letterhead,
  signature,
  onChange,
  onSave,
  onCancel,
}: {
  initial: PdfDesign
  letterhead: Letterhead
  signature?: string
  onChange: (design: PdfDesign) => void
  onSave: (design: PdfDesign) => void
  onCancel: () => void
}) {
  const [draft, setDraft] = useState(initial)
  const [error, setError] = useState('')
  useEffect(() => {
    if (draft !== initial) onChange(draft)
  }, [draft, initial, onChange])
  const set = (changes: Partial<PdfDesign>) => setDraft((d) => ({ ...d, ...changes }))
  const setLabel = (key: 'run' | 'reason', value: string) =>
    setDraft((d) => ({ ...d, labels: { ...d.labels, [key]: value } }))

  const uploadLogo = async (file: File) => {
    try {
      set({ logo: await imageToDataUrl(file, { w: 800, h: 400 }, LOGO_MAX_CHARS) })
      setError('')
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo leer la imagen.')
    }
  }

  const save = () => {
    if (!draft.name.trim()) return setError('Ponle un nombre al diseño.')
    const clean = cleanDesign(draft)
    if (clean) onSave(clean)
  }

  return (
    <div className="design-editor">
      <section className="card form-card stack design-editor__form">
        <h2 className="card__title">{initial.name ? `Editar “${initial.name}”` : 'Nuevo diseño'}</h2>
        <div className="form-grid">
          <div className="field">
            <label htmlFor="de-name">Nombre del diseño</label>
            <input
              id="de-name"
              value={draft.name}
              maxLength={DESIGN_LIMITS.name}
              aria-invalid={error && !draft.name.trim() ? true : undefined}
              onChange={(e) => set({ name: e.target.value })}
            />
          </div>
          <div className="field">
            <label htmlFor="de-header">Encabezado</label>
            <select
              id="de-header"
              value={draft.headerStyle}
              onChange={(e) => set({ headerStyle: e.target.value as HeaderStyle })}
            >
              {HEADER_STYLES.map((h) => (
                <option key={h} value={h}>
                  {HEADER_LABEL[h]}
                </option>
              ))}
            </select>
          </div>
          <div className="field">
            <label htmlFor="de-brand">Nombre del centro</label>
            <input
              id="de-brand"
              value={draft.brand ?? ''}
              placeholder="Si lo dejas vacío, va tu nombre"
              maxLength={DESIGN_LIMITS.brand}
              onChange={(e) => set({ brand: e.target.value })}
            />
          </div>
          <div className="field">
            <label htmlFor="de-tagline">Lema o especialidades</label>
            <input
              id="de-tagline"
              value={draft.tagline ?? ''}
              placeholder="Si lo dejas vacío, va tu especialidad"
              maxLength={DESIGN_LIMITS.tagline}
              onChange={(e) => set({ tagline: e.target.value })}
            />
          </div>
        </div>

        <div className="field">
          <span className="field__label">Logo</span>
          <div className="image-row">
            {draft.logo ? (
              <img className="image-row__img" src={draft.logo} alt="Logo actual" />
            ) : (
              <span className="muted small">Sin logo</span>
            )}
            <label className="btn btn--secondary">
              {draft.logo ? 'Cambiar logo' : 'Subir logo'}
              <input
                type="file"
                accept="image/png,image/jpeg"
                hidden
                onChange={(e) => {
                  const file = e.target.files?.[0]
                  e.target.value = ''
                  if (file) void uploadLogo(file)
                }}
              />
            </label>
            {draft.logo && (
              <button type="button" className="btn btn--secondary" onClick={() => set({ logo: undefined })}>
                Quitar logo
              </button>
            )}
          </div>
        </div>

        <div className="color-row">
          {COLORS.map((c) => (
            <div className="field" key={c.key}>
              <label htmlFor={`de-${c.key}`}>{c.label}</label>
              <input
                id={`de-${c.key}`}
                type="color"
                value={draft.colors[c.key]}
                onChange={(e) => set({ colors: { ...draft.colors, [c.key]: e.target.value } })}
              />
            </div>
          ))}
        </div>

        <div className="form-grid">
          <div className="field">
            <label htmlFor="de-run">Rótulo del RUN en la ficha</label>
            <input
              id="de-run"
              value={draft.labels?.run ?? ''}
              placeholder={`${DEFAULT_LABELS.run} (ej. Historia)`}
              maxLength={DESIGN_LIMITS.label}
              onChange={(e) => setLabel('run', e.target.value)}
            />
          </div>
          <div className="field">
            <label htmlFor="de-reason">Rótulo del motivo</label>
            <input
              id="de-reason"
              value={draft.labels?.reason ?? ''}
              placeholder={`${DEFAULT_LABELS.reason} (ej. Comentario)`}
              maxLength={DESIGN_LIMITS.label}
              onChange={(e) => setLabel('reason', e.target.value)}
            />
          </div>
        </div>

        {error && (
          <p className="field__hint field__hint--error" role="alert">
            {error}
          </p>
        )}
        <div className="actions">
          <button type="button" className="btn" onClick={save}>
            Guardar diseño
          </button>
          <button type="button" className="btn btn--secondary" onClick={onCancel}>
            Cancelar
          </button>
        </div>
      </section>
      <DesignPreview design={draft} letterhead={letterhead} signature={signature} />
    </div>
  )
}

/** Vista previa del PDF con el diseño en edición y un paciente inventado. */
function DesignPreview({
  design,
  letterhead,
  signature,
}: {
  design: PdfDesign
  letterhead: Letterhead
  signature?: string
}) {
  const [url, setUrl] = useState<string>()
  const photos = useRef<Promise<PdfPhoto[]> | null>(null)

  useEffect(() => {
    let alive = true
    let created: string | undefined
    // Espera a que se deje de escribir para no rearmar el PDF en cada tecla.
    const timer = setTimeout(async () => {
      try {
        photos.current ??= samplePhotos().catch(() => [])
        const { buildReportPdf } = await import('../../application/reportPdf')
        const bytes = await buildReportPdf({
          letterhead: {
            ...letterhead,
            name: letterhead.name || 'Dra. Nombre Apellido',
            contact: letterhead.contact || 'Dirección · Teléfono · Correo',
          },
          design: cleanDesign(design) ?? design,
          signature,
          patient: { name: 'Paciente de Ejemplo', runBody: 11111111, birthDate: '1990-05-14' },
          consultation: {
            date: new Date().toISOString().slice(0, 10),
            kind: 'Nasofibroscopía',
            reason: 'Motivo de ejemplo',
            report: SAMPLE_REPORT,
          },
          photos: await photos.current,
        })
        if (!alive) return
        created = URL.createObjectURL(new Blob([bytes as BlobPart], { type: 'application/pdf' }))
        setUrl(created)
      } catch {
        // Sin vista previa no se pierde nada: el diseño se puede guardar igual.
      }
    }, 400)
    return () => {
      alive = false
      clearTimeout(timer)
      if (created) URL.revokeObjectURL(created)
    }
  }, [design, letterhead, signature])

  return (
    <section className="card pdf-preview design-editor__preview" aria-label="Vista previa del PDF">
      {url ? (
        <iframe
          className="pdf-preview__frame"
          src={`${url}#toolbar=0&view=FitH`}
          title="Vista previa del PDF"
        />
      ) : (
        <p className="muted" style={{ margin: 'auto' }}>
          Preparando la vista previa…
        </p>
      )}
    </section>
  )
}
