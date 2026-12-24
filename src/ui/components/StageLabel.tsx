import { isUnsent, stageLabel, type Consultation, type ConsultationStep } from '../../domain/consultation'
import { Icon } from './Icon'

/** En qué va una consulta. Terminada sin enviar lleva la misma advertencia que al terminarla (#116). */
export function StageLabel({
  consultation: c,
  step,
  note = '',
  className = '',
}: {
  consultation: Consultation
  step: ConsultationStep
  /** Va a continuación del estado. */
  note?: string
  className?: string
}) {
  const unsent = isUnsent(c)
  const tone = unsent ? 'status--warn status--unsent' : c.finishedAt ? '' : 'status--warn'
  return (
    <span className={['status', tone, className].filter(Boolean).join(' ')}>
      {unsent && <Icon name="warning" size={16} />}
      <span>
        {stageLabel(c, step)}
        {note}
      </span>
    </span>
  )
}
