import { isFinished, type Consultation, type Photo } from '../../domain/consultation'
import type { Patient } from '../../domain/patient'
import type { StoragePort } from '../../ports/StoragePort'

/** Adaptador en memoria para tests y prototipos. No persiste nada. */
export class MemoryStorage implements StoragePort {
  private patients = new Map<string, Patient>()
  private consultations = new Map<string, Consultation>()
  private photos = new Map<string, Photo>()
  private images = new Map<string, Blob>()
  private reportFiles = new Map<string, Blob>()

  async savePatient(patient: Patient) {
    const clash = [...this.patients.values()].find(
      (p) => p.runBody === patient.runBody && p.profileId === patient.profileId && p.id !== patient.id,
    )
    if (clash) throw new Error(`Ya existe un paciente con el RUN ${patient.runBody}`)
    this.patients.set(patient.id, structuredClone(patient))
  }
  async getPatient(id: string) {
    const p = this.patients.get(id)
    return p && structuredClone(p)
  }
  async findPatientByRun(runBody: number, profileId?: string) {
    const p = [...this.patients.values()].find((x) => x.runBody === runBody && x.profileId === profileId)
    return p && structuredClone(p)
  }
  async listPatients(profileId?: string) {
    return [...this.patients.values()]
      .filter((p) => profileId === undefined || p.profileId === profileId)
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
      .map((p) => structuredClone(p))
  }
  async saveConsultation(c: Consultation) {
    this.consultations.set(c.id, structuredClone(c))
  }
  async getConsultation(id: string) {
    const c = this.consultations.get(id)
    return c && structuredClone(c)
  }
  async listConsultations(patientId: string) {
    return [...this.consultations.values()]
      .filter((c) => c.patientId === patientId)
      .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt))
      .map((c) => structuredClone(c))
  }
  async listFinishedConsultations() {
    return [...this.consultations.values()]
      .filter(isFinished)
      .sort((a, b) => b.finishedAt!.localeCompare(a.finishedAt!))
      .map((c) => structuredClone(c))
  }
  async listSentConsultations(since: string) {
    return [...this.consultations.values()]
      .filter((c) => c.sentAt && c.sentAt >= since)
      .sort((a, b) => b.sentAt!.localeCompare(a.sentAt!))
      .map((c) => structuredClone(c))
  }
  async listOpenConsultations() {
    return [...this.consultations.values()]
      .filter((c) => !isFinished(c) && !c.imported)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .map((c) => structuredClone(c))
  }
  async addPhoto(photo: Photo, image: Blob) {
    this.photos.set(photo.id, structuredClone(photo))
    this.images.set(photo.id, image)
  }
  async updatePhoto(photo: Photo) {
    if (!this.photos.has(photo.id)) throw new Error('La foto no existe')
    this.photos.set(photo.id, structuredClone(photo))
  }
  async listPhotos(consultationId: string) {
    return [...this.photos.values()]
      .filter((p) => p.consultationId === consultationId)
      .sort((a, b) => a.takenAt.localeCompare(b.takenAt))
      .map((p) => structuredClone(p))
  }
  async getPhotoImage(photoId: string) {
    return this.images.get(photoId)
  }
  async deletePhoto(photoId: string) {
    this.photos.delete(photoId)
    this.images.delete(photoId)
  }

  async deleteConsultation(id: string) {
    for (const [photoId, p] of this.photos) {
      if (p.consultationId !== id) continue
      this.photos.delete(photoId)
      this.images.delete(photoId)
    }
    this.reportFiles.delete(id)
    this.consultations.delete(id)
  }

  async saveReportFile(consultationId: string, pdf: Blob) {
    this.reportFiles.set(consultationId, pdf)
  }
  async getReportFile(consultationId: string) {
    return this.reportFiles.get(consultationId)
  }
}
