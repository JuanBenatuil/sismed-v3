import { useState } from 'react'
import { discardConsultation } from '../../application/consultations'
import { notifyDataChanged, useStorage } from '../storage'
import { useModal } from '../useModal'

/**
 * Confirmación para descartar una consulta sin terminar (#85). Borra fotos e informe;
 * el paciente queda en su ficha. Lo oculto en Drive no tiene papelera (ADR 0016).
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
          Se borran sus fotos y lo escrito del informe. Los datos de{' '}
          <span className="dialog__name" title={patientName}>
            {patientName}
          </span>{' '}
          se mantienen en su ficha.
        </p>
        <p className="muted">Se quita de todos tus computadores y no se puede deshacer.</p>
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
