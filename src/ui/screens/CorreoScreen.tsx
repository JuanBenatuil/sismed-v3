import { useEffect, useRef, useState } from 'react'
import {
  cleanMail,
  DEFAULT_MAIL,
  fillMail,
  isDefaultMail,
  MAIL_FIELDS,
  MAIL_LIMITS,
  mailFieldsIn,
  mailValues,
  reviewUrl,
  type MailFormat,
} from '../../domain/mail'
import { composeMail, LOGO_CID, REVIEW_LABEL, type MailLogo } from '../../domain/mailSignature'
import { activeDesign } from '../../domain/pdfDesign'
import type { Profile } from '../../domain/profile'
import { localDate } from '../../application/consultations'
import { draftKeys, loadDraft, saveDraft } from '../drafts'
import { focusInvalid } from '../focusInvalid'
import { formatDate, formatLongDate } from '../format'
import { mailLogo } from '../images'
import { useProfiles } from '../profiles'
import { useUnsaved } from '../unsaved'
import { MailTextEditor, type InsertField } from '../components/MailTextEditor'
import { ScreenHeader } from '../components/ScreenHeader'

type MailText = 'subject' | 'message' | 'reviewLink'

const GROUPS = [...new Set(MAIL_FIELDS.map((f) => f.group))]

/** Sección propia del menú (#123) para el asunto y el mensaje con que se envía el informe (#120). */
export function CorreoScreen() {
  const { active } = useProfiles()
  return (
    <>
      <ScreenHeader title="Correo del informe" />
      <div className="content content--fill">
        {active && <MailFormatEditor key={active.id} profile={active} />}
      </div>
    </>
  )
}

/**
 * El correo dibujado, sin permitir scripts. Se escribe directo en el marco: con `srcDoc`, dos cambios seguidos
 * (el texto y luego el logo) a veces dejaban a la vista el primero.
 */
function MailHtml({ html }: { html: string }) {
  const frame = useRef<HTMLIFrameElement>(null)
  useEffect(() => {
    const doc = frame.current?.contentDocument
    doc?.open()
    doc?.write(html.replace('<head>', '<head><base target="_blank">'))
    doc?.close()
  }, [html])
  return (
    <iframe
      ref={frame}
      className="mail-preview__html"
      title="Correo de ejemplo"
      // Sin scripts; los enlaces se pueden probar y se abren aparte.
      sandbox="allow-same-origin allow-popups allow-popups-to-escape-sandbox"
    />
  )
}

function MailFormatEditor({ profile }: { profile: Profile }) {
  const { update } = useProfiles()
  const stored = profile.mail ?? DEFAULT_MAIL
  const [draft, setDraft] = useState(() => loadDraft<MailFormat>(draftKeys.mail(profile.id)))
  const format = draft ?? stored
  const [saved, setSaved] = useState(false)
  const [error, setError] = useState<{ field: MailText; text: string }>()
  const form = useRef<HTMLElement>(null)
  useEffect(() => {
    if (error) focusInvalid(form.current)
  }, [error])

  /** Sin `next`, o igual a lo guardado, borra el borrador. */
  const keep = (next?: MailFormat) => {
    const changed =
      next &&
      (next.subject !== stored.subject ||
        next.message !== stored.message ||
        next.signature !== stored.signature ||
        (next.reviewLink ?? '') !== (stored.reviewLink ?? ''))
        ? next
        : undefined
    saveDraft(draftKeys.mail(profile.id), changed)
    setDraft(changed)
    setSaved(false)
    setError(undefined)
  }
  const save = () => {
    if (!format.subject.trim()) {
      setError({ field: 'subject', text: 'Escribe el asunto.' })
      return false
    }
    if (!format.message.trim()) {
      setError({ field: 'message', text: 'Escribe el mensaje.' })
      return false
    }
    if (format.reviewLink?.trim() && !reviewUrl(format.reviewLink)) {
      setError({ field: 'reviewLink', text: 'Pega la dirección completa, que empiece con https://' })
      return false
    }
    // Con el formato de la app no queda nada propio que guardar.
    update(profile.id, { mail: cleanMail(format) ?? DEFAULT_MAIL })
    keep()
    setSaved(true)
    return true
  }
  useUnsaved(!!draft, { save, discard: () => keep() })

  /** Agrega un dato donde quedó el cursor; sin haber tocado nada, no hay dónde. */
  const insert = useRef<InsertField>(undefined)
  const [target, setTarget] = useState<'subject' | 'message'>()
  const focused = (field: 'subject' | 'message') => (fn: InsertField) => {
    insert.current = fn
    setTarget(field)
  }

  const [today] = useState(() => localDate(new Date()))
  const used = mailFieldsIn(format)
  const uses = (...keys: string[]) => used.some((f) => keys.includes(f.key))
  const values = mailValues(
    { name: 'Marcela Fuentes Araya', runBody: 11111111 },
    { kind: profile.templates[0]?.name ?? 'Nasofibroscopía', reason: 'Control' },
    profile.letterhead,
    { short: formatDate(today), long: formatLongDate(today) },
  )
  const missing = used.filter((f) => !values[f.key]).map((f) => f.label.toLowerCase())
  const notes = [
    ...(uses('nombre', 'nombre_completo') ? [] : ['El correo no lleva el nombre del paciente.']),
    ...(uses('fecha', 'fecha_completa') ? [] : ['El correo no lleva la fecha de la consulta.']),
    ...(missing.length
      ? [`Falta completar en tu perfil: ${missing.join(', ')}. No saldrá en el correo.`]
      : []),
  ]
  const preview = fillMail(format, values)

  const design = activeDesign(profile.designs, profile.designId)
  const [logo, setLogo] = useState<MailLogo>()
  useEffect(() => {
    let alive = true
    void mailLogo(design).then((l) => alive && setLogo(l))
    return () => {
      alive = false
    }
  }, [design])
  const signed = format.signature !== false
  const link = reviewUrl(format.reviewLink)
  // El mismo HTML que se envía; aquí el logo va incrustado porque no hay correo que lo traiga.
  const html = composeMail(
    preview.text,
    signed ? { letterhead: profile.letterhead, colors: design.colors, logo } : undefined,
    [],
    link ? { link, color: design.colors.primary } : undefined,
  ).html?.replace(`cid:${LOGO_CID}`, logo?.dataUrl ?? '')

  const editor = (field: 'subject' | 'message', label: string, maxChars: number) => (
    <div className={`field mail-format__${field}`}>
      <span className="field__label">{label}</span>
      <MailTextEditor
        id={`mf-${field}`}
        label={label}
        value={format[field]}
        maxChars={maxChars}
        oneLine={field === 'subject'}
        invalid={error?.field === field}
        onChange={(text) => keep({ ...format, [field]: text })}
        onFocus={focused(field)}
      />
      {error?.field === field && <span className="field__hint field__hint--error">{error.text}</span>}
    </div>
  )

  return (
    <div className="design-editor">
      <section ref={form} className="card send-card design-editor__form" aria-label="Formato del correo">
        <div className="send-card__body stack">
          {editor('subject', 'Asunto', MAIL_LIMITS.formatSubject)}
          {editor('message', 'Mensaje', MAIL_LIMITS.formatMessage)}
          <div className="mail-data">
            <p className="muted small" style={{ margin: 0 }}>
              {target
                ? `Agregar al ${target === 'subject' ? 'asunto' : 'mensaje'}, donde está el cursor:`
                : 'Haz clic en el asunto o en el mensaje para agregar un dato:'}
            </p>
            {GROUPS.map((group) => (
              <div key={group} className="mail-data__row" role="group" aria-label={group}>
                <span className="muted small">{group}</span>
                <div className="mail-data__list">
                  {MAIL_FIELDS.filter((f) => f.group === group).map((f) => (
                    <button
                      key={f.key}
                      type="button"
                      className="mail-data__add"
                      disabled={!target}
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => insert.current?.(f.key)}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </div>
          <div className="field">
            <label htmlFor="mf-reviewLink">Enlace para opiniones (opcional)</label>
            <input
              id="mf-reviewLink"
              type="url"
              value={format.reviewLink ?? ''}
              maxLength={MAIL_LIMITS.reviewLink}
              aria-invalid={error?.field === 'reviewLink' ? true : undefined}
              onChange={(e) => keep({ ...format, reviewLink: e.target.value || undefined })}
            />
            {error?.field === 'reviewLink' ? (
              <span className="field__hint field__hint--error">{error.text}</span>
            ) : (
              <span className="field__hint">Con un enlace, el correo lleva el botón “{REVIEW_LABEL}”.</span>
            )}
          </div>
          {notes.map((n) => (
            <p key={n} className="field__hint field__hint--warn" role="status" style={{ margin: 0 }}>
              {n}
            </p>
          ))}
          {!isDefaultMail(format) && (
            <div>
              <button
                type="button"
                className="link small"
                onClick={() => keep({ ...DEFAULT_MAIL, reviewLink: format.reviewLink })}
              >
                Volver al original
              </button>
            </div>
          )}
        </div>
        <div className="send-card__foot">
          <div className="actions">
            <button type="button" className="btn" onClick={save}>
              Guardar correo
            </button>
            {draft && (
              <>
                <button type="button" className="btn btn--secondary" onClick={() => keep()}>
                  Descartar cambios
                </button>
                <span className="field__hint" role="status" style={{ alignSelf: 'center' }}>
                  Cambios sin guardar
                </span>
              </>
            )}
            {saved && (
              <span className="field__hint field__hint--ok" role="status" style={{ alignSelf: 'center' }}>
                Guardado
              </span>
            )}
          </div>
        </div>
      </section>
      <section
        className="card form-card design-editor__preview mail-preview"
        aria-label="Vista previa del correo"
      >
        <h2 className="card__title">Así le llega al paciente</h2>
        <p className="mail-preview__subject">{preview.subject}</p>
        {html ? <MailHtml html={html} /> : <p className="mail-preview__text">{preview.text}</p>}
        <div className="mail-sign">
          <label className="mail-sign__check">
            <input
              type="checkbox"
              checked={signed}
              onChange={(e) => {
                const { signature: _old, ...rest } = format
                keep(e.target.checked ? rest : { ...rest, signature: false })
              }}
            />
            Firma al pie con el logo y tus datos
          </label>
          {signed && (
            <p className="muted small" style={{ margin: 0 }}>
              {design.logo
                ? 'El logo sale del diseño del PDF y tus datos, del perfil (en Ajustes).'
                : 'Tus datos salen del perfil. Para que lleve logo, elige en Ajustes un diseño del PDF con logo.'}
            </p>
          )}
        </div>
        <p className="muted small mail-preview__foot">
          Paciente inventado. El PDF va adjunto y los videos, como enlaces al final.
        </p>
      </section>
    </div>
  )
}
