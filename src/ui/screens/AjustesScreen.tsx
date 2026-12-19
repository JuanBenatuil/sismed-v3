import { useState, type FormEvent } from 'react'
import { LETTERHEAD_LIMITS, type Letterhead } from '../../domain/letterhead'
import { ScreenHeader } from '../components/ScreenHeader'
import { loadLetterhead, saveLetterhead } from '../letterhead'

const FIELDS: { key: keyof Letterhead; label: string; placeholder: string }[] = [
  { key: 'name', label: 'Nombre del médico', placeholder: 'Dra. Ana Pérez' },
  { key: 'specialty', label: 'Especialidad', placeholder: 'Otorrinolaringología' },
  {
    key: 'contact',
    label: 'Contacto (dirección, teléfono o correo)',
    placeholder: 'Av. Ejemplo 123, Santiago',
  },
]

export function AjustesScreen() {
  const [value, setValue] = useState(loadLetterhead)
  const [saved, setSaved] = useState(false)

  const submit = (e: FormEvent) => {
    e.preventDefault()
    setValue(saveLetterhead(value))
    setSaved(true)
  }

  return (
    <>
      <ScreenHeader title="Ajustes" />
      <div className="content">
        <form className="card form-card" onSubmit={submit} noValidate>
          <h2 className="card__title">Membrete del informe</h2>
          <p className="muted small" style={{ margin: 0 }}>
            Va arriba de cada página del PDF. Se guarda en este equipo hasta que existan los perfiles de
            médico.
          </p>
          <div className="form-grid">
            {FIELDS.map((f) => (
              <div className="field" key={f.key}>
                <label htmlFor={`lh-${f.key}`}>{f.label}</label>
                <input
                  id={`lh-${f.key}`}
                  value={value[f.key]}
                  placeholder={f.placeholder}
                  maxLength={LETTERHEAD_LIMITS[f.key]}
                  onChange={(e) => {
                    setValue({ ...value, [f.key]: e.target.value })
                    setSaved(false)
                  }}
                />
              </div>
            ))}
          </div>
          <div className="actions">
            <button type="submit" className="btn">
              Guardar membrete
            </button>
            {saved && (
              <span className="field__hint field__hint--ok" role="status" style={{ alignSelf: 'center' }}>
                Guardado
              </span>
            )}
          </div>
        </form>
        <section className="card empty">
          <h2 className="card__title">Cuenta y respaldo</h2>
          <p className="muted" style={{ margin: 0 }}>
            Sin nube conectada: todo se guarda solo en este equipo. Conectar Google Drive llega en un próximo
            bloque.
          </p>
        </section>
      </div>
    </>
  )
}
