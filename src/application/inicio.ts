import { isDiscarded, resumeStep, type Consultation, type ConsultationStep } from '../domain/consultation'
import type { Patient } from '../domain/patient'
import type { StoragePort } from '../ports/StoragePort'

export interface ConsultationItem {
  consultation: Consultation
  patient: Patient
}

/** Una sin terminar, con el paso en que se retoma. */
export interface OpenItem extends ConsultationItem {
  step: ConsultationStep
}

/** Agrega el paciente y deja solo las del perfil activo. */
export async function withPatients(store: StoragePort, list: Consultation[], profileId?: string) {
  // Todos los pacientes de una vez: el historial crece y no conviene pedirlos uno por uno.
  const patients = new Map((await store.listPatients()).map((p) => [p.id, p]))
  const items: ConsultationItem[] = []
  for (const consultation of list) {
    const patient = patients.get(consultation.patientId)
    if (!patient) continue
    const owner = consultation.profileId ?? patient.profileId
    if (profileId && owner !== profileId) continue
    items.push({ consultation, patient })
  }
  return items
}

/** Historial de terminadas del perfil, de cualquier día, la última en terminarse primero (#124). */
export async function finishedConsultations(
  store: StoragePort,
  profileId: string | undefined,
): Promise<ConsultationItem[]> {
  return withPatients(store, await store.listFinishedConsultations(), profileId)
}

/** Consultas sin terminar del perfil, de cualquier día, las más nuevas primero (#85). */
export async function unfinishedConsultations(
  store: StoragePort,
  profileId: string | undefined,
): Promise<OpenItem[]> {
  const list = (await store.listOpenConsultations()).filter((c) => !isDiscarded(c))
  const items = await withPatients(store, list, profileId)
  return Promise.all(
    items.map(async (item) => {
      const c = item.consultation
      // Solo las antiguas, sin paso guardado, necesitan mirar si ya tienen fotos.
      const hasPhotos = !c.lastStep && (await store.listPhotos(c.id)).length > 0
      return { ...item, step: resumeStep(c, hasPhotos) }
    }),
  )
}

export interface TrashItem extends ConsultationItem {
  photos: number
}

/** Consultas del perfil en la papelera, la última descartada primero (#127). */
export async function discardedConsultations(
  store: StoragePort,
  profileId: string | undefined,
): Promise<TrashItem[]> {
  const list = (await store.listOpenConsultations()).filter(isDiscarded)
  const items = await withPatients(store, list, profileId)
  const out = await Promise.all(
    items.map(async (i) => ({ ...i, photos: (await store.listPhotos(i.consultation.id)).length })),
  )
  return out.sort((a, b) => b.consultation.discardedAt!.localeCompare(a.consultation.discardedAt!))
}
