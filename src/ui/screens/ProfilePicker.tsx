import { useState, type FormEvent } from 'react'
import { PROFILE_LIMITS } from '../../domain/profile'
import { useBackupState } from '../backup'
import { useProfiles } from '../profiles'
import { AccountCard } from './AjustesScreen'

/** "¿Quién atiende?": elegir o crear perfil, sin PIN (ADR 0002). */
export function ProfilePicker() {
  const { profiles, choose, add } = useProfiles()
  const backup = useBackupState()
  const [name, setName] = useState('')
  const [error, setError] = useState('')

  const submit = (e: FormEvent) => {
    e.preventDefault()
    if (!name.trim()) return setError('Escribe el nombre del médico.')
    choose(add(name).id)
  }

  return (
    <main className="picker">
      <div className="picker__box">
        <div className="sidebar__brand picker__brand">
          <img src={`${import.meta.env.BASE_URL}icon-192.png`} alt="" />
          SisMed
        </div>
        <section className="card stack">
          <h1 className="card__title">{profiles.length ? '¿Quién atiende?' : 'Crea tu perfil'}</h1>
          {profiles.length > 0 && (
            <ul className="picker__list" aria-label="Perfiles">
              {profiles.map((p) => (
                <li key={p.id}>
                  <button type="button" className="picker__item" onClick={() => choose(p.id)}>
                    <span className="truncate" title={p.name}>
                      {p.name}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          <form className="stack" onSubmit={submit} noValidate>
            <div className="field">
              <label htmlFor="new-profile">{profiles.length ? 'Agregar perfil' : 'Nombre del médico'}</label>
              <input
                id="new-profile"
                value={name}
                placeholder="Dra. Ana Pérez"
                maxLength={PROFILE_LIMITS.name}
                aria-invalid={error ? true : undefined}
                onChange={(e) => {
                  setName(e.target.value)
                  setError('')
                }}
              />
              {error && <span className="field__hint field__hint--error">{error}</span>}
            </div>
            <div className="actions">
              <button type="submit" className={profiles.length ? 'btn btn--secondary' : 'btn'}>
                {profiles.length ? 'Agregar' : 'Crear perfil'}
              </button>
            </div>
          </form>
        </section>
        {!backup.email && (
          <AccountCard intro="¿Ya usan SisMed en otro equipo? Conecta la cuenta Google para traer los perfiles." />
        )}
      </div>
    </main>
  )
}
