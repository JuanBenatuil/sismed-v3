/** RUN chileno: cuerpo numérico + dígito verificador (0-9 o K), módulo 11. */

export function checkDigit(body: number): string {
  let sum = 0
  let factor = 2
  for (let n = body; n > 0; n = Math.floor(n / 10)) {
    sum += (n % 10) * factor
    factor = factor === 7 ? 2 : factor + 1
  }
  const r = 11 - (sum % 11)
  return r === 11 ? '0' : r === 10 ? 'K' : String(r)
}

/** Quita puntos, guion y espacios; deja dígitos y K en mayúscula. */
export function cleanRun(input: string): string {
  return input.replace(/[^0-9kK]/g, '').toUpperCase()
}

export type RunCheck =
  | { valid: true; body: number; dv: string; formatted: string }
  | { valid: false; reason: 'incompleto' | 'formato' | 'verificador'; expectedDv?: string }

export function checkRun(input: string): RunCheck {
  const clean = cleanRun(input)
  if (clean.length < 2) return { valid: false, reason: 'incompleto' }
  const bodyText = clean.slice(0, -1)
  const dv = clean.slice(-1)
  if (!/^\d{6,8}$/.test(bodyText)) return { valid: false, reason: 'formato' }
  const body = Number(bodyText)
  const expected = checkDigit(body)
  if (expected !== dv) return { valid: false, reason: 'verificador', expectedDv: expected }
  return { valid: true, body, dv, formatted: formatRun(body) }
}

/** 12345678 → "12.345.678-5" */
export function formatRun(body: number): string {
  return `${String(body).replace(/\B(?=(\d{3})+(?!\d))/g, '.')}-${checkDigit(body)}`
}
