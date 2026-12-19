import type { Consultation, Photo } from '../domain/consultation'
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

  /** Guarda una foto nueva con su imagen, en una sola operación. */
  addPhoto(photo: Photo, image: Blob): Promise<void>
  /** Actualiza solo los datos de una foto (selección, orden, rótulo). */
  updatePhoto(photo: Photo): Promise<void>
  /** Fotos de una consulta, por hora de captura. */
  listPhotos(consultationId: string): Promise<Photo[]>
  getPhotoImage(photoId: string): Promise<Blob | undefined>
}
