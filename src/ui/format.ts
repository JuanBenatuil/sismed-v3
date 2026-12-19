import { ageOn, insuranceLabel, type Patient } from '../domain/patient'
import { formatRun } from '../domain/run'

const dateFmt = new Intl.DateTimeFormat('es-CL', { day: 'numeric', month: 'short', year: 'numeric' })

export function formatDate(isoOrDay: string): string {
  const d = isoOrDay.length === 10 ? new Date(`${isoOrDay}T12:00:00`) : new Date(isoOrDay)
  return dateFmt.format(d).replace('.', '')
}

export function patientSummary(p: Patient, today = new Date()): string {
  const parts = [`RUN ${formatRun(p.runBody)}`]
  if (p.birthDate) parts.push(`${ageOn(p.birthDate, today)} años`)
  const ins = insuranceLabel(p)
  if (ins) parts.push(ins)
  return parts.join(' · ')
}
