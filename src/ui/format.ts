import { localDate } from '../application/consultations'

const dateFmt = new Intl.DateTimeFormat('es-CL', { day: 'numeric', month: 'short', year: 'numeric' })

export function formatDate(isoOrDay: string): string {
  const d = isoOrDay.length === 10 ? new Date(`${isoOrDay}T12:00:00`) : new Date(isoOrDay)
  return dateFmt.format(d).replace('.', '')
}

const longDateFmt = new Intl.DateTimeFormat('es-CL', { day: 'numeric', month: 'long', year: 'numeric' })

/** "24 de diciembre de 2026", de un día AAAA-MM-DD. */
export const formatLongDate = (day: string) => longDateFmt.format(new Date(`${day}T12:00:00`))

export const formatTime = (iso: string) =>
  new Date(iso).toLocaleTimeString('es-CL', { hour: '2-digit', minute: '2-digit', hour12: false })

/** "Hoy", "Ayer" o "12 dic 2026", de un día AAAA-MM-DD. */
export function formatDay(day: string, today = new Date()) {
  const yesterday = new Date(today)
  yesterday.setDate(today.getDate() - 1)
  if (day === localDate(today)) return 'Hoy'
  if (day === localDate(yesterday)) return 'Ayer'
  return formatDate(day)
}

/** "Hoy 17:51", "Ayer 18:20" o "12 dic 2026, 09:10". */
export function formatMoment(iso: string, today = new Date()) {
  const day = formatDay(localDate(new Date(iso)), today)
  return `${day}${day === 'Hoy' || day === 'Ayer' ? '' : ','} ${formatTime(iso)}`
}
