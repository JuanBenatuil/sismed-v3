import { NEUTRAL_SALUTATION, SALUTATIONS, type Salutation } from '../../domain/patient'

interface Props {
  value: Salutation | undefined
  /** Lo que sugiere el primer nombre. */
  suggestion?: Salutation
  onChange: (value: Salutation | undefined) => void
}

/** Saludo del paciente para el correo (#131): un clic elige, otro clic lo deja sin elegir. */
export function SalutationButtons({ value, onChange }: Props) {
  return (
    <div className="salutation" role="group" aria-label="Saludo en el correo">
      {SALUTATIONS.map((s) => (
        <button
          key={s}
          type="button"
          className="btn btn--secondary salutation__option"
          aria-pressed={value === s}
          onClick={() => onChange(value === s ? undefined : s)}
        >
          {s}
        </button>
      ))}
    </div>
  )
}

export function SalutationHint({ value, suggestion }: Omit<Props, 'onChange'>) {
  if (value) return null
  return (
    <span className="field__hint">
      {suggestion ? `Por el nombre sería “${suggestion}”. ` : ''}Sin elegir el saludo, sale “
      {NEUTRAL_SALUTATION}”.
    </span>
  )
}

/** El saludo como un campo propio del formulario. */
export function SalutationPicker(props: Props) {
  return (
    <fieldset className="field fieldset">
      <legend>Saludo en el correo</legend>
      <SalutationButtons {...props} />
      <SalutationHint {...props} />
    </fieldset>
  )
}
