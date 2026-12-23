import { isFinished, type Consultation } from '../domain/consultation'
import type { Patient } from '../domain/patient'
import type { StoragePort } from '../ports/StoragePort'
import { localDate } from './consultations'

export interface ConsultationItem {
  consultation: Consultation
  patient: Patient
}

/** Agrega el paciente y deja solo las del perfil activo. */
async function withPatients(store: StoragePort, list: Consultation[], profileId?: string) {
  const items: ConsultationItem[] = []
  for (const consultation of list) {
    const patient = await store.getPatient(consultation.patientId)
    if (!patient) continue
    const owner = consultation.profileId ?? patient.profileId
    if (profileId && owner !== profileId) continue
    items.push({ consultation, patient })
  }
  return items
}

/** Consultas de hoy del perfil, las más nuevas primero (#64). */
export async function todaysConsultations(
  store: StoragePort,
  profileId: string | undefined,
  now = new Date(),
): Promise<ConsultationItem[]> {
  return withPatients(store, await store.listConsultationsOn(localDate(now)), profileId)
}

/** Terminadas hoy del perfil, por la hora en que se terminaron (la que se muestra), la última primero. */
export async function finishedToday(
  store: StoragePort,
  profileId: string | undefined,
  now = new Date(),
): Promise<ConsultationItem[]> {
  const items = (await todaysConsultations(store, profileId, now)).filter((i) => isFinished(i.consultation))
  return items.sort((a, b) => b.consultation.finishedAt!.localeCompare(a.consultation.finishedAt!))
}

/** Consultas sin terminar del perfil, de cualquier día, las más nuevas primero (#85). */
export async function unfinishedConsultations(
  store: StoragePort,
  profileId: string | undefined,
): Promise<ConsultationItem[]> {
  return withPatients(store, await store.listOpenConsultations(), profileId)
}
