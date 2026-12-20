import { useState, type FormEvent } from 'react'
import { PROFILE_LIMITS, profileInitials } from '../../domain/profile'
import { useBackupState } from '../backup'
import { useProfiles } from '../profiles'
import { AccountCard } from './AjustesScreen'

/** "¿Quién atiende hoy?": elegir o crear perfil, sin PIN (ADR 0002). Tarjetas grandes sobre navy (prototipo B). */
export function ProfilePicker() {
  const { profiles, choose, add } = useProfiles()
  const backup = useBackupState()
  const first = profiles.length === 0
  const [adding, setAdding] = useState(first)
  const [name, setName] = useState('')
  const [error, setError] = useState('')
  const [connecting, setConnecting] = useState(false)

  const submit = (e: FormEvent) => {
    e.preventDefault()
    if (!name.trim()) return setError('Escribe el nombre del médico.')
    choose(add(name).id)
  }

  const cancel = () => {
    setAdding(false)
    setName('')
    setError('')
  }

  return (
    <main className="picker">
      <div className="picker__box">
        <div className="picker__brand">
          <img src={`${import.meta.env.BASE_URL}icon-192.png`} alt="" />
          SisMed
        </div>
        <h1 className="picker__title">{first ? 'Crea tu perfil' : '¿Quién atiende hoy?'}</h1>

        <ul className="picker__grid" aria-label="Perfiles">
          {profiles.map((p) => (
            <li key={p.id}>
              <button type="button" className="picker__card" onClick={() => choose(p.id)}>
                <span className="picker__avatar" aria-hidden="true">
                  {profileInitials(p.name)}
                </span>
                <span className="picker__name truncate" title={p.name}>
                  {p.name}
                </span>
                {p.letterhead.specialty && (
                  <span className="picker__sub truncate" title={p.letterhead.specialty}>
                    {p.letterhead.specialty}
                  </span>
                )}
              </button>
            </li>
          ))}
          <li>
            {adding ? (
              <form className="picker__card picker__card--form" onSubmit={submit} noValidate>
                <label htmlFor="new-profile" className="picker__name">
                  {first ? 'Nombre del médico' : 'Agregar perfil'}
                </label>
                <input
                  id="new-profile"
                  value={name}
                  placeholder="Dra. Ana Pérez"
                  maxLength={PROFILE_LIMITS.name}
                  autoFocus={!first}
                  aria-invalid={error ? true : undefined}
                  onChange={(e) => {
                    setName(e.target.value)
                    setError('')
                  }}
                />
                {error && <span className="picker__error">{error}</span>}
                <div className="picker__actions">
                  <button type="submit" className="btn">
                    {first ? 'Crear perfil' : 'Agregar'}
                  </button>
                  {!first && (
                    <button type="button" className="btn picker__cancel" onClick={cancel}>
                      Cancelar
                    </button>
                  )}
                </div>
              </form>
            ) : (
              <button
                type="button"
                className="picker__card picker__card--add"
                onClick={() => setAdding(true)}
              >
                <span className="picker__avatar picker__avatar--add" aria-hidden="true">
                  +
                </span>
                <span className="picker__name">Agregar perfil</span>
                <span className="picker__sub">Otro médico</span>
              </button>
            )}
          </li>
        </ul>

        {backup.email ? (
          <p className="picker__account truncate" title={backup.email}>
            Cuenta conectada: {backup.email} · Google Drive
          </p>
        ) : connecting ? (
          <div className="picker__connect">
            <AccountCard intro="Conecta la cuenta Google para traer los perfiles y respaldar todo en su Drive." />
          </div>
        ) : (
          <p className="picker__account">
            ¿Ya usan SisMed en otro equipo?{' '}
            <button type="button" className="picker__link" onClick={() => setConnecting(true)}>
              Conectar cuenta Google
            </button>
          </p>
        )}
      </div>
    </main>
  )
}
