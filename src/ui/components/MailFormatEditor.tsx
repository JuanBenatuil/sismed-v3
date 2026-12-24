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
  type MailFormat,
} from '../../domain/mail'
import type { Profile } from '../../domain/profile'
import { localDate } from '../../application/consultations'
import { draftKeys, loadDraft, saveDraft } from '../drafts'
import { focusInvalid } from '../focusInvalid'
import { formatDate, formatLongDate } from '../format'
import { useProfiles } from '../profiles'
import { useLeave, useUnsaved } from '../unsaved'
import { MailTextEditor, type InsertField } from './MailTextEditor'
import { ScreenHeader } from './ScreenHeader'

const GROUPS = [...new Set(MAIL_FIELDS.map((f) => f.group))]

/** Editar el asunto y el mensaje con que se envía el informe (#120), con vista previa. */
export function MailFormatEditor({ profile, onClose }: { profile: Profile; onClose: () => void }) {
  const { update } = useProfiles()
  const leave = useLeave()
  const stored = profile.mail ?? DEFAULT_MAIL
  const [draft, setDraft] = useState(() => loadDraft<MailFormat>(draftKeys.mail(profile.id)))
  const format = draft ?? stored
  const [saved, setSaved] = useState(false)
  const [error, setError] = useState<{ field: keyof MailFormat; text: string }>()
  const form = useRef<HTMLElement>(null)
  useEffect(() => {
    if (error) focusInvalid(form.current)
  }, [error])

  /** Sin `next`, o igual a lo guardado, borra el borrador. */
  const keep = (next?: MailFormat) => {
    const changed =
      next && (next.subject !== stored.subject || next.message !== stored.message) ? next : undefined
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
    // Con el formato de la app no queda nada propio que guardar.
    update(profile.id, { mail: cleanMail(format) ?? DEFAULT_MAIL })
    keep()
    setSaved(true)
    return true
  }
  useUnsaved(!!draft, { save, discard: () => keep() })

  /** Agrega un dato donde quedó el cursor; sin haber tocado nada, no hay dónde. */
  const insert = useRef<InsertField>(undefined)
  const [target, setTarget] = useState<keyof MailFormat>()
  const focused = (field: keyof MailFormat) => (fn: InsertField) => {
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

  const editor = (field: keyof MailFormat, label: string, maxChars: number) => (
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
    <>
      <ScreenHeader title="Correo del informe" onBack={() => leave(onClose)} />
      <div className="content content--fill">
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
              {notes.map((n) => (
                <p key={n} className="field__hint field__hint--warn" role="status" style={{ margin: 0 }}>
                  {n}
                </p>
              ))}
              {!isDefaultMail(format) && (
                <div>
                  <button type="button" className="link small" onClick={() => keep(DEFAULT_MAIL)}>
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
            <p className="mail-preview__text">{preview.text}</p>
            <p className="muted small mail-preview__foot">
              Ejemplo con un paciente inventado. El PDF va adjunto y, si hay videos, sus enlaces van al final.
            </p>
          </section>
        </div>
      </div>
    </>
  )
}
