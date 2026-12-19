/** Fecha de nacimiento escrita en tres campos (día, mes, año), más rápida que el calendario del navegador. */

export const MONTHS = [
  'enero',
  'febrero',
  'marzo',
  'abril',
  'mayo',
  'junio',
  'julio',
  'agosto',
  'septiembre',
  'octubre',
  'noviembre',
  'diciembre',
]

export interface BirthParts {
  day: string
  /** '1'..'12' o '' */
  month: string
  year: string
}

export type BirthResult = { ok: true; iso?: string } | { ok: false; error: string }

/** Todo vacío = sin fecha (válido). Si hay algo, debe ser una fecha real, no futura, desde 1900. */
export function parseBirthDate({ day, month, year }: BirthParts, today: Date): BirthResult {
  const [d, m, y] = [day.trim(), month.trim(), year.trim()]
  if (!d && !m && !y) return { ok: true }
  if (!d || !m || !y) return { ok: false, error: 'Completa día, mes y año' }
  if (!/^\d{1,2}$/.test(d) || !/^\d{1,2}$/.test(m) || !/^\d{4}$/.test(y))
    return { ok: false, error: 'Revisa la fecha (año con 4 dígitos)' }
  const [dn, mn, yn] = [Number(d), Number(m), Number(y)]
  const date = new Date(yn, mn - 1, dn)
  if (date.getFullYear() !== yn || date.getMonth() !== mn - 1 || date.getDate() !== dn)
    return { ok: false, error: 'Esa fecha no existe' }
  if (yn < 1900) return { ok: false, error: 'El año debe ser 1900 o después' }
  if (date > today) return { ok: false, error: 'La fecha no puede ser futura' }
  return { ok: true, iso: `${y}-${String(mn).padStart(2, '0')}-${String(dn).padStart(2, '0')}` }
}

export function splitBirthDate(iso?: string): BirthParts {
  if (!iso) return { day: '', month: '', year: '' }
  const [y, m, d] = iso.split('-')
  return { day: String(Number(d)), month: String(Number(m)), year: y }
}
