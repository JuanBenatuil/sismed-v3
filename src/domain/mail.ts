export const MAIL_LIMITS = { to: 100, text: 2000 } as const

/** Asunto del correo con el informe. */
export function reportSubject(kind: string, dateLabel: string) {
  return `Informe de ${kind} del ${dateLabel}`
}

/** Mensaje por defecto, editable antes de enviar. */
export function reportMessage(patientName: string, kind: string, dateLabel: string, doctor: string) {
  const first = patientName.trim().split(/\s+/)[0] ?? ''
  return [
    `Hola${first ? ` ${first}` : ''}:`,
    '',
    `Le adjunto el informe de su ${kind.toLowerCase()} del ${dateLabel}.`,
    '',
    'Saludos cordiales,',
    doctor,
  ]
    .join('\n')
    .trim()
}
