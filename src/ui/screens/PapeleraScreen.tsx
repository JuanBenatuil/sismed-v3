import { useState } from 'react'
import { restoreConsultation } from '../../application/consultations'
import { discardedConsultations } from '../../application/inicio'
import { TRASH_DAYS } from '../../domain/consultation'
import { ScreenHeader } from '../components/ScreenHeader'
import { formatMoment } from '../format'
import { useProfiles } from '../profiles'
import { notifyDataChanged, useLoad, useStorage } from '../storage'

const DAY_MS = 24 * 3600_000

function daysLeft(discardedAt: string, today: Date) {
  const left = Math.ceil((Date.parse(discardedAt) + TRASH_DAYS * DAY_MS - today.getTime()) / DAY_MS)
  if (left > TRASH_DAYS) return `Se borra en ${TRASH_DAYS} días`
  return left > 1 ? `Se borra en ${left} días` : 'Se borra pronto'
}

/** Consultas descartadas (#127): se recuperan con sus fotos hasta que cumplen su plazo. */
export function PapeleraScreen({ onBack }: { onBack: () => void }) {
  const store = useStorage()
  const profileId = useProfiles().active?.id
  const [today] = useState(() => new Date())
  const items = useLoad((s) => discardedConsultations(s, profileId), profileId ?? '')

  return (
    <>
      <ScreenHeader title="Papelera" onBack={onBack} />
      <div className="content content--fill">
        <section className="card home split--fill">
          <p className="muted trash__intro">
            Las consultas descartadas se guardan aquí {TRASH_DAYS} días, con sus fotos. Al recuperar una,
            vuelve a “Sin terminar”.
          </p>
          {items && items.length === 0 && <p className="muted small home__empty">La papelera está vacía.</p>}
          {items && items.length > 0 && (
            <ul className="home__list" aria-label="Consultas en la papelera">
              {items.map(({ consultation: c, patient: p, photos }) => (
                <li key={c.id} className="home__row">
                  <span className="num muted small">{formatMoment(c.createdAt, today)}</span>
                  <span className="home__name truncate" title={p.name}>
                    {p.name}
                  </span>
                  <span className="muted small num">
                    {photos === 1 ? '1 foto' : `${photos} fotos`} · {daysLeft(c.discardedAt!, today)}
                  </span>
                  <span className="home__acts">
                    <button
                      type="button"
                      className="btn btn--secondary btn--sm"
                      aria-label={`Recuperar la consulta de ${p.name}`}
                      onClick={() => void restoreConsultation(store, c.id).then(notifyDataChanged)}
                    >
                      Recuperar
                    </button>
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </>
  )
}
