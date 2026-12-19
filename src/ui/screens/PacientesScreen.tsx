import { useState } from 'react'
import { searchPatients } from '../../application/patients'
import { initials } from '../../domain/patient'
import { Icon } from '../components/Icon'
import { ScreenHeader } from '../components/ScreenHeader'
import { formatDate, patientSummary } from '../format'
import { useLoad } from '../storage'

export function PacientesScreen({
  onOpen,
  onNew,
}: {
  onOpen: (id: string) => void
  onNew: (query: string) => void
}) {
  const [query, setQuery] = useState('')
  const patients = useLoad((s) => searchPatients(s, query), query)
  const total = useLoad((s) => s.listPatients().then((l) => l.length), '')

  return (
    <>
      <ScreenHeader crumb="SisMed" title="Pacientes" />
      <div className="content">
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
              {patients.map((p) => (
                <button key={p.id} type="button" className="row" onClick={() => onOpen(p.id)}>
                  <span className="avatar">{initials(p.name)}</span>
                  <span className="row__main">
                    <span className="row__name" title={p.name}>
                      {p.name}
                    </span>
                    <span className="row__sub muted" style={{ fontSize: 'var(--fs-sm)' }}>
                      {patientSummary(p)}
                    </span>
                  </span>
                  <span className="row__meta">Actualizado {formatDate(p.updatedAt)}</span>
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
