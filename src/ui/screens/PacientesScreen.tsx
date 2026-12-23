import { useState } from 'react'
import { searchPatients } from '../../application/patients'
import { ageOn, insuranceLabel } from '../../domain/patient'
import { formatRun } from '../../domain/run'
import { Icon } from '../components/Icon'
import { ScreenHeader } from '../components/ScreenHeader'
import { formatDate } from '../format'
import { useProfiles } from '../profiles'
import { useLoad } from '../storage'

export function PacientesScreen({
  onOpen,
  onNew,
}: {
  onOpen: (id: string) => void
  onNew: (query: string) => void
}) {
  const [query, setQuery] = useState('')
  const [today] = useState(() => new Date())
  // Cada perfil ve solo sus pacientes (#55).
  const profileId = useProfiles().active?.id
  const patients = useLoad((s) => searchPatients(s, query, profileId), `${profileId}|${query}`)
  const total = useLoad((s) => s.listPatients(profileId).then((l) => l.length), profileId ?? '')

  return (
    <>
      <ScreenHeader title="Pacientes" />
      <div className="content content--wide">
        <div className="toolbar">
          <label className="search">
            <Icon name="search" />
            <span className="sr-only">Buscar paciente</span>
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Buscar por RUN o nombre"
              autoFocus
            />
          </label>
          <button type="button" className="btn" onClick={() => onNew(query)}>
            <Icon name="plus" />
            Paciente nuevo
          </button>
        </div>

        {total === 0 ? (
          <section className="card empty">
            <h2 className="card__title">Todavía no hay pacientes</h2>
            <p className="muted" style={{ margin: 0 }}>
              Registra el primero con su RUN. Queda guardado en este equipo, aunque no haya internet.
            </p>
          </section>
        ) : (
          patients && (
            <section className="list">
              <div className="list__head">
                <h2>{query.trim() ? 'Resultados' : 'Pacientes recientes'}</h2>
                <span className="muted" style={{ fontSize: 'var(--fs-sm)' }}>
                  {patients.length} {patients.length === 1 ? 'paciente' : 'pacientes'}
                </span>
              </div>
              {patients.length > 0 && (
                <div className="ptable__row ptable__cols" aria-hidden="true">
                  <span>Nombre</span>
                  <span>RUN</span>
                  <span>Edad</span>
                  <span>Previsión</span>
                  <span>Actualizado</span>
                </div>
              )}
              {patients.map((p) => (
                <button key={p.id} type="button" className="ptable__row" onClick={() => onOpen(p.id)}>
                  <span className="ptable__name truncate" title={p.name}>
                    {p.name}
                  </span>
                  <span className="num">{formatRun(p.runBody)}</span>
                  <span className="num">{p.birthDate ? `${ageOn(p.birthDate, today)} años` : '—'}</span>
                  <span className="truncate">{insuranceLabel(p) ?? '—'}</span>
                  <span className="num muted">{formatDate(p.updatedAt)}</span>
                </button>
              ))}
              {patients.length === 0 && (
                <div className="empty" style={{ padding: '28px 18px' }}>
                  <span className="muted">
                    No hay pacientes que coincidan con “{query.trim().slice(0, 40)}”.
                  </span>
                  <button type="button" className="btn btn--secondary" onClick={() => onNew(query)}>
                    Registrar paciente nuevo
                  </button>
                </div>
              )}
            </section>
          )
        )}
      </div>
    </>
  )
}
