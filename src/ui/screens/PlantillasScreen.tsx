import { useEffect, useRef, useState } from 'react'
import type { Profile } from '../../domain/profile'
import { parseReport, serializeReport } from '../../domain/reportDoc'
import { TEMPLATE_LIMITS, type ReportTemplate } from '../../domain/reportTemplate'
import { ReportEditor } from '../components/ReportEditor'
import { ScreenHeader } from '../components/ScreenHeader'
import { loadDraft, saveDraft } from '../drafts'
import { focusInvalid } from '../focusInvalid'
import { useProfiles } from '../profiles'
import { useUnsaved } from '../unsaved'

/** Sección propia del menú para las plantillas de informe (#100); antes vivían en Ajustes. */
export function PlantillasScreen() {
  const { active } = useProfiles()
  return (
    <>
      <ScreenHeader title="Plantillas de informe" />
      <div className="content content--fill">
        {active && <TemplatesCard key={active.id} profile={active} />}
      </div>
    </>
  )
}

type Draft = { list: ReportTemplate[]; selected: string }

const draftKey = (profileId: string) => `sismed.templatesDraft.${profileId}`

/** El editor reescribe el texto a su manera ("1." vuelve como "1. "): eso no es un cambio. */
const comparable = (list: ReportTemplate[]) =>
  JSON.stringify(list.map((t) => ({ ...t, text: serializeReport(parseReport(t.text)) })))

/** Plantillas del informe del perfil activo (#35). El nombre es el examen de la consulta. */
function TemplatesCard({ profile }: { profile: Profile }) {
  const { update } = useProfiles()
  const [draft, setDraft] = useState(() => loadDraft<Draft>(draftKey(profile.id)))
  const list = draft?.list ?? profile.templates
  const [selected, setSelected] = useState(draft?.selected ?? profile.templates[0]?.id)
  const [saved, setSaved] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [error, setError] = useState('')
  const current = list.find((t) => t.id === selected) ?? list[0]

  /** `next` undefined, o igual a lo guardado, borra el borrador. */
  const keep = (next?: ReportTemplate[], nextSelected = current.id) => {
    const changed = next && comparable(next) !== comparable(profile.templates)
    const d = changed ? { list: next, selected: nextSelected } : undefined
    saveDraft(draftKey(profile.id), d)
    setDraft(d)
    setSaved(false)
    setError('')
  }
  const select = (id: string) => {
    setSelected(id)
    setConfirmDelete(false)
    if (draft) keep(list, id)
  }
  const edit = (changes: Partial<ReportTemplate>) =>
    keep(list.map((t) => (t.id === current.id ? { ...t, ...changes } : t)))
  const save = (next = list, nextSelected = current.id) => {
    const unnamed = next.find((t) => !t.name.trim())
    if (unnamed) {
      setSelected(unnamed.id)
      setError('Cada plantilla necesita el nombre del examen.')
      return false
    }
    update(profile.id, { templates: next })
    keep()
    setSelected(nextSelected)
    setSaved(true)
    return true
  }
  const add = () => {
    const t = { id: crypto.randomUUID(), name: 'Examen nuevo', text: '' }
    keep([...list, t], t.id)
    setSelected(t.id)
  }
  const remove = () => {
    if (!confirmDelete) return setConfirmDelete(true)
    const next = list.filter((t) => t.id !== current.id)
    keep(next, next[0].id)
    setSelected(next[0].id)
    setConfirmDelete(false)
    save(next, next[0].id)
  }
  const discard = () => {
    keep()
    setConfirmDelete(false)
  }

  useUnsaved(!!draft, { save: () => save(), discard })
  const card = useRef<HTMLElement>(null)
  useEffect(() => {
    if (error) focusInvalid(card.current)
  }, [error])

  return (
    <section ref={card} className="card stack templates" aria-label="Plantillas de informe">
      <div className="form-grid">
        <div className="field">
          <label htmlFor="tpl-pick">Plantilla</label>
          <select id="tpl-pick" value={current.id} onChange={(e) => select(e.target.value)}>
            {list.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name || 'Sin nombre'}
              </option>
            ))}
          </select>
        </div>
        <div className="field">
          <label htmlFor="tpl-name">Nombre del examen</label>
          <input
            id="tpl-name"
            value={current.name}
            maxLength={TEMPLATE_LIMITS.name}
            aria-invalid={error && !current.name.trim() ? true : undefined}
            onChange={(e) => edit({ name: e.target.value })}
          />
        </div>
      </div>
      <div className="field templates__text">
        <span className="field__label" id="tpl-text-label">
          Texto de la plantilla
        </span>
        <div className="rich-box">
          <ReportEditor
            key={current.id}
            id="tpl-text"
            label="Texto de la plantilla"
            value={current.text}
            maxChars={TEMPLATE_LIMITS.chars}
            onChange={(text) => edit({ text })}
            minimal
            history
          />
        </div>
      </div>
      {error && (
        <p className="field__hint field__hint--error" role="alert">
          {error}
        </p>
      )}
      <div className="actions">
        <button type="button" className="btn" onClick={() => save()}>
          Guardar plantillas
        </button>
        <button
          type="button"
          className="btn btn--secondary"
          disabled={list.length >= TEMPLATE_LIMITS.count}
          onClick={add}
        >
          Agregar plantilla
        </button>
        <button type="button" className="btn btn--secondary" disabled={list.length <= 1} onClick={remove}>
          {confirmDelete ? 'Confirmar: eliminar' : 'Eliminar plantilla'}
        </button>
        {draft && (
          <>
            <button type="button" className="btn btn--secondary" onClick={discard}>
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
    </section>
  )
}
