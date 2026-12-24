import type { ReactNode } from 'react'
import { useModal } from '../useModal'
import { Icon } from './Icon'

/** Ventana emergente a pantalla completa para avisos que piden decidir antes de seguir. */
export function ConfirmDialog({
  title,
  children,
  cancelLabel,
  confirmLabel,
  onCancel,
  onConfirm,
  busy,
  danger,
  warning,
}: {
  title: string
  children: ReactNode
  cancelLabel: string
  confirmLabel: string
  onCancel: () => void
  onConfirm: () => void
  busy?: boolean
  /** El botón de confirmar borra algo: va en rojo. */
  danger?: boolean
  /** Algo quedaría sin hacer: lleva el triángulo de advertencia y el botón principal es volver. */
  warning?: boolean
}) {
  const ref = useModal<HTMLDivElement>(onCancel)
  return (
    <div className="scrim" onClick={(e) => e.target === e.currentTarget && onCancel()}>
      <div ref={ref} className="dialog" role="alertdialog" aria-modal="true" aria-label={title}>
        <h2 className={warning ? 'dialog__title dialog__title--warn' : 'dialog__title'}>
          {warning && <Icon name="warning" size={26} />}
          {title}
        </h2>
        {children}
        <div className="actions dialog__actions">
          <button
            type="button"
            className={warning ? 'btn' : 'btn btn--secondary'}
            data-autofocus
            onClick={onCancel}
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            className={danger ? 'btn btn--danger' : warning ? 'btn btn--secondary' : 'btn'}
            data-no-renew
            onClick={onConfirm}
            disabled={busy}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  )
}
