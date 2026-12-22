/**
 * Membrete del informe. Mientras no existan perfiles (#9) se guarda en este equipo (Ajustes).
 * Con los perfiles, cada médico tendrá el suyo.
 */
export interface Letterhead {
  /** Ej. "Dra. Ana Pérez" */
  name: string
  /** Ej. "Otorrinolaringología" */
  specialty: string
  address: string
  phone: string
  email: string
  /**
   * Pie del documento: dirección, teléfono y correo en una línea. Se arma solo a partir de los tres;
   * se guarda igual para el PDF y para los equipos que aún tienen una versión anterior.
   */
  contact: string
}

export const LETTERHEAD_LIMITS = {
  name: 80,
  specialty: 80,
  address: 120,
  phone: 30,
  email: 100,
  contact: 260,
} as const

export const EMPTY_LETTERHEAD: Letterhead = {
  name: '',
  specialty: '',
  address: '',
  phone: '',
  email: '',
  contact: '',
}

type ContactParts = Pick<Letterhead, 'address' | 'phone' | 'email'>

export function composeContact({ address, phone, email }: ContactParts): string {
  return [address, phone, email]
    .map((v) => v.trim())
    .filter(Boolean)
    .join(' · ')
}

/** Reparte la línea de contacto antigua. Lo que no es claramente correo o teléfono queda en dirección. */
export function splitContact(line: string): ContactParts {
  const phone: string[] = []
  const email: string[] = []
  const address: string[] = []
  for (const part of line.split(/[·|;\n]/).map((p) => p.trim())) {
    if (!part) continue
    if (/^[^\s@,]+@[^\s@,]+\.[^\s@,]+$/.test(part)) email.push(part)
    else if (/^\+?[\d\s()-]{7,}$/.test(part)) phone.push(part)
    else address.push(part)
  }
  return { address: address.join(' · '), phone: phone.join(' / '), email: email.join(' / ') }
}

/** Recorta cada campo a su largo máximo y quita espacios sobrantes. */
export function cleanLetterhead(input: Partial<Letterhead>): Letterhead {
  const clean = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '')
  const parts = {
    address: clean(input.address, LETTERHEAD_LIMITS.address),
    phone: clean(input.phone, LETTERHEAD_LIMITS.phone),
    email: clean(input.email, LETTERHEAD_LIMITS.email),
  }
  // Perfil guardado por una versión anterior: solo trae la línea de contacto.
  if (!composeContact(parts)) {
    const old = splitContact(clean(input.contact, LETTERHEAD_LIMITS.contact))
    parts.address = old.address.slice(0, LETTERHEAD_LIMITS.address)
    parts.phone = old.phone.slice(0, LETTERHEAD_LIMITS.phone)
    parts.email = old.email.slice(0, LETTERHEAD_LIMITS.email)
  }
  return {
    name: clean(input.name, LETTERHEAD_LIMITS.name),
    specialty: clean(input.specialty, LETTERHEAD_LIMITS.specialty),
    ...parts,
    contact: composeContact(parts),
  }
}
