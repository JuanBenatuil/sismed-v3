/** Previsiones que se ofrecen al registrar (#70): Fonasa, isapres abiertas, FF.AA., particular y otra. */
export const INSURANCES = [
  'Fonasa',
  'Isapre Banmédica',
  'Isapre Colmena',
  'Isapre Consalud',
  'Isapre CruzBlanca',
  'Isapre Esencial',
  'Isapre Nueva Masvida',
  'Isapre Vida Tres',
  'Capredena',
  'Dipreca',
  'Particular',
  'Otra',
] as const
/** 'Isapre' a secas quedó de pacientes antiguos: se sigue mostrando, pero ya no se ofrece. */
export type Insurance = (typeof INSURANCES)[number] | 'Isapre'

/**
 * Largos máximos de cada texto (regla "a prueba de balas", docs/DISENO.md §6).
 * Se aplican en el formulario (maxLength) y se validan al guardar.
 */
export const LIMITS = {
  name: 80,
  email: 100,
  insuranceOther: 40,
  phoneCode: 4,
  phoneNumber: 20,
} as const

/** Cómo se saluda al paciente en el correo (#131). */
export const SALUTATIONS = ['Estimada', 'Estimado'] as const
export type Salutation = (typeof SALUTATIONS)[number]
/** El de un paciente sin saludo elegido. */
export const NEUTRAL_SALUTATION = 'Estimado/a'

export interface Patient {
  id: string
  /**
   * Perfil (médico) dueño del paciente (#55). Cada perfil ve solo sus pacientes.
   * Los antiguos no lo tienen: se les asigna con `assignPatientOwners`.
   */
  profileId?: string
  /** Cuerpo numérico del RUN (sin dígito verificador). Único dentro de cada perfil. */
  runBody: number
  name: string
  /** AAAA-MM-DD */
  birthDate?: string
  insurance?: Insurance
  /** Solo si insurance es 'Otra': cuál (escrita a mano). */
  insuranceOther?: string
  email?: string
  /** Elegido o confirmado por el médico; sin elegir, el correo dice 'Estimado/a'. */
  salutation?: Salutation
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

/** Previsión para mostrar: si es "Otra", la que se escribió a mano. */
export function insuranceLabel(p: Pick<Patient, 'insurance' | 'insuranceOther'>): string | undefined {
  return p.insurance === 'Otra' && p.insuranceOther ? p.insuranceOther : p.insurance
}
