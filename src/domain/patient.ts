export type Insurance = 'Fonasa' | 'Isapre' | 'Particular' | 'Otra'
export const INSURANCES: Insurance[] = ['Fonasa', 'Isapre', 'Particular', 'Otra']

export interface Patient {
  id: string
  /** Cuerpo numérico del RUN (sin dígito verificador). Único por paciente. */
  runBody: number
  name: string
  /** AAAA-MM-DD */
  birthDate?: string
  insurance?: Insurance
  email?: string
  phone?: string
  createdAt: string
  updatedAt: string
}

/** Minúsculas, sin tildes ni espacios repetidos: para buscar "jose" y encontrar "José". */
export function normalizeText(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim()
}

export function ageOn(birthDate: string, today: Date): number {
  const [y, m, d] = birthDate.split('-').map(Number)
  let age = today.getFullYear() - y
  const month = today.getMonth() + 1
  if (month < m || (month === m && today.getDate() < d)) age--
  return age
}

export function initials(name: string): string {
  const parts = name.trim().split(/\s+/)
  return ((parts[0]?.[0] ?? '') + (parts[1]?.[0] ?? '')).toUpperCase()
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
export function isValidEmail(email: string): boolean {
  return EMAIL.test(email.trim())
}
