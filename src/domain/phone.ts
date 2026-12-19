/** Teléfono con código de país explícito (+56 por defecto, editable para extranjeros). */

export const DEFAULT_PHONE_CODE = '+56'

export type PhoneResult = { ok: true; phone?: string } | { ok: false; error: string }

export function joinPhone(code: string, number: string): PhoneResult {
  const n = number.trim().replace(/\s+/g, ' ')
  if (!n) return { ok: true }
  const c = code.trim().replace(/^\+?/, '+')
  if (!/^\+\d{1,3}$/.test(c)) return { ok: false, error: 'El código de país es + y de 1 a 3 dígitos' }
  if (!/^[\d\s-]+$/.test(n)) return { ok: false, error: 'Solo números en el teléfono' }
  const digits = n.replace(/\D/g, '').length
  if (digits < 6 || digits > 15) return { ok: false, error: 'Revisa el número de teléfono' }
  return { ok: true, phone: `${c} ${n}` }
}

export function splitPhone(phone?: string): { code: string; number: string } {
  const m = phone?.match(/^(\+\d{1,3})\s*(.*)$/)
  if (m) return { code: m[1], number: m[2] }
  return { code: DEFAULT_PHONE_CODE, number: phone ?? '' }
}
