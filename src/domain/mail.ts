import type { Consultation } from './consultation'
import type { Letterhead } from './letterhead'
import type { Patient } from './patient'
import { formatRun } from './run'
import { salutationFor } from './salutation'

/** Largos del correo que sale (`subject`, `text`) y, en caracteres visibles, de su formato. */
export const MAIL_LIMITS = {
  to: 100,
  subject: 250,
  text: 4000,
  formatSubject: 150,
  formatMessage: 2000,
  reviewLink: 500,
  /** Tope al leer un formato guardado, con sus llaves. */
  stored: 8000,
} as const

/** Datos que se ponen solos en el correo (#120). En el formato van como `{clave}` (ADR 0017). */
export const MAIL_FIELDS = [
  { key: 'saludo', label: 'Estimado/a', group: 'Paciente' },
  { key: 'nombre', label: 'Primer nombre', group: 'Paciente' },
  { key: 'nombre_completo', label: 'Nombre completo', group: 'Paciente' },
  { key: 'run', label: 'RUN', group: 'Paciente' },
  { key: 'examen', label: 'Examen', group: 'Consulta' },
  { key: 'fecha', label: 'Fecha', group: 'Consulta' },
  { key: 'fecha_completa', label: 'Fecha completa', group: 'Consulta' },
  { key: 'motivo', label: 'Motivo', group: 'Consulta' },
  { key: 'medico', label: 'Nombre del médico', group: 'Médico' },
  { key: 'especialidad', label: 'Especialidad', group: 'Médico' },
  { key: 'direccion', label: 'Dirección', group: 'Médico' },
  { key: 'telefono', label: 'Teléfono', group: 'Médico' },
  { key: 'correo', label: 'Correo', group: 'Médico' },
] as const

export type MailField = (typeof MAIL_FIELDS)[number]
export type MailKey = MailField['key']
export type MailValues = Record<MailKey, string>

/** Formato del asunto y del mensaje de un médico. Texto plano con datos `{clave}`. */
export interface MailFormat {
  subject: string
  message: string
  /** false: sin la firma al pie (#126). Si falta, va con firma. */
  signature?: false
  /** Dirección para opinar sobre la atención (#137): con ella, el correo lleva un botón. */
  reviewLink?: string
}

export const DEFAULT_MAIL: MailFormat = {
  subject: 'Informe de {examen} del {fecha}',
  message: [
    'Hola {nombre}:',
    '',
    'Le adjunto el informe de su {examen} del {fecha}.',
    '',
    'Saludos cordiales,',
    '{medico}',
  ].join('\n'),
}

const field = (key: string) => MAIL_FIELDS.find((f) => f.key === key)

export type MailPart = { text: string } | { field: MailField }

/** Separa una línea en texto y datos. Lo que no es un dato conocido queda como texto. */
export function mailParts(line: string): MailPart[] {
  const parts: MailPart[] = []
  let text = ''
  for (const piece of line.split(/(\{[a-z_]+\})/)) {
    const f = piece.startsWith('{') ? field(piece.slice(1, -1)) : undefined
    if (!f) {
      text += piece
      continue
    }
    if (text) parts.push({ text })
    parts.push({ field: f })
    text = ''
  }
  if (text) parts.push({ text })
  return parts
}

/** Datos que usa un formato, sin repetir. */
export function mailFieldsIn(format: MailFormat): MailField[] {
  const used = mailParts(`${format.subject}\n${format.message}`).flatMap((p) =>
    'field' in p ? [p.field] : [],
  )
  return [...new Set(used)]
}

/** "Audiometría PEAT" → "audiometría PEAT": minúsculas, menos las siglas. */
const midSentence = (s: string) =>
  s.replace(/\S+/g, (w) => (w.length > 1 && w === w.toUpperCase() ? w : w.toLowerCase()))

/** Una línea con sus datos puestos; undefined si solo era el rótulo de un dato vacío. */
function fillLine(line: string, values: MailValues, prose: boolean): string | undefined {
  const parts = mailParts(line)
  const missing = parts.some((p) => 'field' in p && !values[p.field.key])
  if (missing && !parts.some((p) => 'field' in p && values[p.field.key])) {
    const label = parts.map((p) => ('text' in p ? p.text : '')).join('')
    if (!/\p{L}/u.test(label) || /:\s*$/.test(label)) return undefined
  }
  let out = ''
  for (const p of parts) {
    if ('text' in p) out += p.text
    else {
      const value = values[p.field.key]
      const starts = !out.trim() || /[.:!?]\s*$/.test(out)
      out += prose && p.field.key === 'examen' && !starts ? midSentence(value) : value
    }
  }
  return missing ? closeGaps(out) : out
}

/** Junta lo que queda alrededor de un dato vacío: espacios dobles y separadores sueltos ("a ·  · b"). */
const closeGaps = (line: string) =>
  line
    .replace(/([·|])(?:\s*[·|])+/g, '$1')
    .replace(/^[\s·|]+|[\s·|]+$/g, '')
    .replace(/ {2,}/g, ' ')
    .replace(/ +([.,;:])/g, '$1')

/** Asunto y mensaje listos para enviar. */
export function fillMail(format: MailFormat, values: MailValues): { subject: string; text: string } {
  const lines = format.message.split('\n').map((l) => fillLine(l, values, true))
  return {
    subject: (fillLine(format.subject, values, false) ?? '').trim().slice(0, MAIL_LIMITS.subject),
    text: lines
      .filter((l) => l !== undefined)
      .join('\n')
      .trim()
      .slice(0, MAIL_LIMITS.text),
  }
}

/** Valores de los datos para una consulta. Las fechas llegan ya escritas. */
export function mailValues(
  patient: Pick<Patient, 'name' | 'runBody'>,
  consultation: Pick<Consultation, 'kind' | 'reason'>,
  letterhead: Letterhead,
  dates: { short: string; long: string },
): MailValues {
  return {
    saludo: salutationFor(patient.name),
    nombre: patient.name.trim().split(/\s+/)[0] ?? '',
    nombre_completo: patient.name.trim(),
    run: formatRun(patient.runBody),
    examen: consultation.kind,
    fecha: dates.short,
    fecha_completa: dates.long,
    motivo: consultation.reason?.trim() ?? '',
    medico: letterhead.name,
    especialidad: letterhead.specialty,
    direccion: letterhead.address,
    telefono: letterhead.phone,
    correo: letterhead.email,
  }
}

export const isDefaultMail = (f: MailFormat) =>
  f.subject === DEFAULT_MAIL.subject && f.message === DEFAULT_MAIL.message && f.signature !== false

/** La dirección pegada, lista para el botón (#137); undefined si no es una dirección web. */
export function reviewUrl(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined
  const url = raw.trim().replace(/^www\./i, 'https://www.')
  return /^https?:\/\/[^\s<>"]+\.[^\s<>"]+$/i.test(url) && url.length <= MAIL_LIMITS.reviewLink
    ? url
    : undefined
}

/** Formato que viene de afuera (equipo o Drive). Sin forma válida, o igual al de la app, no se guarda. */
export function cleanMail(raw: unknown): MailFormat | undefined {
  const { subject, message, signature, reviewLink } = (raw ?? {}) as Partial<
    Record<keyof MailFormat, unknown>
  >
  if (typeof subject !== 'string' || typeof message !== 'string') return undefined
  const link = reviewUrl(reviewLink)
  const clean = {
    subject: subject.replace(/\s+/g, ' ').trim().slice(0, MAIL_LIMITS.stored),
    message: message.replace(/\r\n?/g, '\n').trim().slice(0, MAIL_LIMITS.stored),
    ...(signature === false ? { signature: false as const } : {}),
    ...(link ? { reviewLink: link } : {}),
  }
  return clean.subject && clean.message && (link || !isDefaultMail(clean)) ? clean : undefined
}
