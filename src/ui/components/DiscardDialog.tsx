import { useState } from 'react'
import { discardConsultation } from '../../application/consultations'
import { TRASH_DAYS } from '../../domain/consultation'
import { notifyDataChanged, useLoad, useStorage } from '../storage'
import { useModal } from '../useModal'

/**
 * Confirmación para descartar una consulta sin terminar (#85). Va a la papelera de la app con sus fotos
 * y su informe (#127); el paciente queda en su ficha.
 */
export function DiscardDialog({
  consultationId,
  patientName,
  onDone,
  onCancel,
}: {
  consultationId: string
  patientName: string
  onDone: () => void
  onCancel: () => void
}) {
  const store = useStorage()
  const photos = useLoad((s) => s.listPhotos(consultationId).then((p) => p.length), consultationId) ?? 0
  const [busy, setBusy] = useState(false)
  const ref = useModal<HTMLDivElement>(onCancel)

  async function confirm() {
    setBusy(true)
    await discardConsultation(store, consultationId)
    notifyDataChanged()
    onDone()
  }

  return (
    <div className="scrim" onClick={(e) => e.target === e.currentTarget && onCancel()}>
      <div ref={ref} className="dialog" role="alertdialog" aria-modal="true" aria-labelledby="discard-title">
        <h2 id="discard-title" className="dialog__title">
          ¿Descartar esta consulta?
        </h2>
        <p className="muted">
          La consulta de{' '}
          <span className="dialog__name" title={patientName}>
            {patientName}
          </span>{' '}
          pasa a la papelera
          {photos > 0 && (
            <>
              {' '}
              con <strong>{photos === 1 ? 'su foto' : `sus ${photos} fotos`}</strong>
            </>
          )}
          .
        </p>
        <p className="muted">
          La puedes recuperar durante {TRASH_DAYS} días desde Inicio. Después se borra de todos tus
          computadores.
        </p>
        <div className="actions dialog__actions">
          <button type="button" className="btn btn--secondary" data-autofocus onClick={onCancel}>
            Volver
          </button>
          <button type="button" className="btn btn--danger" onClick={confirm} disabled={busy}>
            Descartar consulta
          </button>
        </div>
      </div>
    </div>
  )
}
