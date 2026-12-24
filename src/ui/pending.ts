import type { BackupState } from './backup'

/** Qué falta subir a Drive, dicho igual en el menú, al cerrar y en Ajustes (#133). */

const count = (n: number, one: string, many: string) => (n === 1 ? `1 ${one}` : `${n} ${many}`)

/** "12 fotos y 1 correo". Los cambios de fichas solo se nombran si no hay otra cosa: van junto a las fotos. */
export function whatIsLeft({ photos, mails, urgent }: BackupState) {
  const parts = [
    ...(photos ? [count(photos, 'foto', 'fotos')] : []),
    ...(mails ? [count(mails, 'correo', 'correos')] : []),
  ]
  return parts.join(' y ') || count(urgent, 'cambio', 'cambios')
}

/** "Faltan 12 fotos y 1 correo por subir". */
export function missing(s: BackupState) {
  const only = (s.photos || s.mails ? s.photos + s.mails : s.urgent) === 1
  if (s.mails && !s.photos) return only ? 'Falta enviar 1 correo' : `Faltan ${s.mails} correos por enviar`
  return only ? `Falta subir ${whatIsLeft(s)}` : `Faltan ${whatIsLeft(s)} por subir`
}

/** "63 de 150 importados · unos 8 min". */
export function importProgress({ imports: { left, total, minutes } }: BackupState) {
  const time =
    minutes === undefined ? '' : minutes <= 1 ? ' · 1\u00a0min' : ` · unos\u00a0${minutes}\u00a0min`
  return `${total - left} de ${total} importados${time}`
}

/** Solo queda una importación por subir. */
export const onlyImports = (s: BackupState) => s.imports.left > 0 && !s.urgent
