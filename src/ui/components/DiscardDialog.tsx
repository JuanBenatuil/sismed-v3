import { useEffect, useRef, useState } from 'react'
import { discardConsultation } from '../../application/consultations'
import { notifyDataChanged, useStorage } from '../storage'

/**
 * Confirmación para descartar una consulta sin terminar (#85). Borra fotos e informe;
 * el paciente queda en su ficha. En Drive, lo respaldado va a la papelera (30 días).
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
  const cancelRef = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    cancelRef.current?.focus()
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onCancel()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onCancel])

  async function confirm() {
    setBusy(true)
    await discardConsultation(store, consultationId)
    notifyDataChanged()
    onDone()
  }

  return (
    <div className="scrim" onClick={(e) => e.target === e.currentTarget && onCancel()}>
      <div className="dialog" role="alertdialog" aria-modal="true" aria-labelledby="discard-title">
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
        <p className="muted">Si ya estaba respaldada, queda 30 días en la papelera de Drive.</p>
        <div className="actions dialog__actions">
          <button ref={cancelRef} type="button" className="btn btn--secondary" onClick={onCancel}>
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
