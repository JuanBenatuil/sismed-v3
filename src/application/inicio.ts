import { resumeStep, type Consultation, type ConsultationStep } from '../domain/consultation'
import type { Patient } from '../domain/patient'
import type { StoragePort } from '../ports/StoragePort'
import { localDate } from './consultations'

export interface ConsultationItem {
  consultation: Consultation
  patient: Patient
}

/** Una sin terminar, con el paso en que se retoma. */
export interface OpenItem extends ConsultationItem {
  step: ConsultationStep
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

/** Consultas sin terminar del perfil, de cualquier día, las más nuevas primero (#85). */
export async function unfinishedConsultations(
  store: StoragePort,
  profileId: string | undefined,
): Promise<OpenItem[]> {
  const items = await withPatients(store, await store.listOpenConsultations(), profileId)
  return Promise.all(
    items.map(async (item) => {
      const c = item.consultation
      // Solo las antiguas, sin paso guardado, necesitan mirar si ya tienen fotos.
      const hasPhotos = !c.lastStep && (await store.listPhotos(c.id)).length > 0
      return { ...item, step: resumeStep(c, hasPhotos) }
    }),
  )
}
