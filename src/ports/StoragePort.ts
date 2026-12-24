import type { Consultation, Photo } from '../domain/consultation'
import type { Patient } from '../domain/patient'

/**
 * Almacenamiento (ADR 0003). El dominio y los casos de uso solo conocen esta interfaz.
 * Todo adaptador debe pasar `src/test/storageContract.ts`.
 */
export interface StoragePort {
  savePatient(patient: Patient): Promise<void>
  getPatient(id: string): Promise<Patient | undefined>
  /** El RUN es único dentro de cada perfil (#55): busca el del mismo perfil (o sin perfil). */
  findPatientByRun(runBody: number, profileId?: string): Promise<Patient | undefined>
  /** Más recientemente actualizados primero. Con `profileId`, solo los de ese perfil. */
  listPatients(profileId?: string): Promise<Patient[]>

  saveConsultation(consultation: Consultation): Promise<void>
  getConsultation(id: string): Promise<Consultation | undefined>
  /** Más recientes primero (por fecha). */
  listConsultations(patientId: string): Promise<Consultation[]>
  /** Consultas terminadas, de todos los pacientes y fechas; la última en terminarse primero (#124). */
  listFinishedConsultations(): Promise<Consultation[]>
  /** Consultas con un informe enviado desde `since` (ISO), de todos los pacientes; el último envío primero (#125). */
  listSentConsultations(since: string): Promise<Consultation[]>
  /** Consultas sin terminar (ni importadas), de todos los pacientes y fechas; más nuevas primero (#85). */
  listOpenConsultations(): Promise<Consultation[]>

  /** Guarda una foto nueva con su imagen, en una sola operación. */
  addPhoto(photo: Photo, image: Blob): Promise<void>
  /** Actualiza solo los datos de una foto (selección, orden, rótulo). */
  updatePhoto(photo: Photo): Promise<void>
  /** Fotos de una consulta, por hora de captura. */
  listPhotos(consultationId: string): Promise<Photo[]>
  getPhotoImage(photoId: string): Promise<Blob | undefined>
  /** Borra una foto y su imagen (fotos no elegidas al terminar la consulta, #82). Si no existe, nada. */
  deletePhoto(photoId: string): Promise<void>
  /** Borra la consulta con sus fotos y su PDF (descartar, #85). No toca al paciente. */
  deleteConsultation(id: string): Promise<void>

  /** PDF que es el informe de la consulta (informes importados, #62). Reemplaza al anterior. */
  saveReportFile(consultationId: string, pdf: Blob): Promise<void>
  getReportFile(consultationId: string): Promise<Blob | undefined>
}
