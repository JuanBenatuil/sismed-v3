import type { Consultation } from '../domain/consultation'
import type { Patient } from '../domain/patient'

/**
 * Almacenamiento (ADR 0003). El dominio y los casos de uso solo conocen esta interfaz.
 * Todo adaptador debe pasar `src/test/storageContract.ts`.
 */
export interface StoragePort {
  savePatient(patient: Patient): Promise<void>
  getPatient(id: string): Promise<Patient | undefined>
  findPatientByRun(runBody: number): Promise<Patient | undefined>
  /** Más recientemente actualizados primero. */
  listPatients(): Promise<Patient[]>

  saveConsultation(consultation: Consultation): Promise<void>
  getConsultation(id: string): Promise<Consultation | undefined>
  /** Más recientes primero (por fecha). */
  listConsultations(patientId: string): Promise<Consultation[]>
}
