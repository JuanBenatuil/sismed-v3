import { useState } from 'react'
import type { Profile } from '../../domain/profile'
import { TEMPLATE_LIMITS, type ReportTemplate } from '../../domain/reportTemplate'
import { ReportEditor } from '../components/ReportEditor'
import { ScreenHeader } from '../components/ScreenHeader'
import { useProfiles } from '../profiles'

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

/** Plantillas del informe del perfil activo (#35). El nombre es el examen de la consulta. */
function TemplatesCard({ profile }: { profile: Profile }) {
  const { update } = useProfiles()
  const [list, setList] = useState<ReportTemplate[]>(profile.templates)
  const [selected, setSelected] = useState(profile.templates[0]?.id)
  const [saved, setSaved] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [error, setError] = useState('')
  const current = list.find((t) => t.id === selected) ?? list[0]

  const edit = (changes: Partial<ReportTemplate>) => {
    setList(list.map((t) => (t.id === current.id ? { ...t, ...changes } : t)))
    setSaved(false)
    setError('')
  }
  const save = (next = list) => {
    if (next.some((t) => !t.name.trim())) return setError('Cada plantilla necesita el nombre del examen.')
    update(profile.id, { templates: next })
    setSaved(true)
  }
  const add = () => {
    const t = { id: crypto.randomUUID(), name: 'Examen nuevo', text: '' }
    setList([...list, t])
    setSelected(t.id)
    setSaved(false)
  }
  const remove = () => {
    if (!confirmDelete) return setConfirmDelete(true)
    const next = list.filter((t) => t.id !== current.id)
    setList(next)
    setSelected(next[0]?.id)
    setConfirmDelete(false)
    save(next)
  }

  return (
    <section className="card stack templates" aria-label="Plantillas de informe">
      <div className="form-grid">
        <div className="field">
          <label htmlFor="tpl-pick">Plantilla</label>
          <select
            id="tpl-pick"
            value={current.id}
            onChange={(e) => {
              setSelected(e.target.value)
              setConfirmDelete(false)
            }}
          >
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
        {saved && (
          <span className="field__hint field__hint--ok" role="status" style={{ alignSelf: 'center' }}>
            Guardado
          </span>
        )}
      </div>
    </section>
  )
}
