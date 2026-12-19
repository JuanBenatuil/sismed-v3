import Dexie, { type EntityTable } from 'dexie'
import type { Consultation, Photo } from '../../domain/consultation'
import type { Patient } from '../../domain/patient'
import type { StoragePort } from '../../ports/StoragePort'

/** Almacenamiento local en IndexedDB (siempre activo, ADR 0003/0004). */
export class DexieStorage implements StoragePort {
  private db: Dexie & {
    patients: EntityTable<Patient, 'id'>
    consultations: EntityTable<Consultation, 'id'>
    photos: EntityTable<Photo, 'id'>
    photoImages: EntityTable<{ id: string; image: Blob }, 'id'>
  }

  constructor(name = 'sismed') {
    this.db = new Dexie(name) as DexieStorage['db']
    // v1. Para cambiar el esquema: agregar version(2) con su upgrade, nunca editar la v1.
    this.db.version(1).stores({
      patients: 'id, &runBody, updatedAt',
      consultations: 'id, patientId, date',
    })
    // v2: fotos de la consulta (#11). La imagen va en otra tabla para listar sin cargar los JPEG.
    this.db.version(2).stores({
      photos: 'id, consultationId',
      photoImages: 'id',
    })
  }

  async savePatient(patient: Patient) {
    await this.db.patients.put(patient)
  }
  getPatient(id: string) {
    return this.db.patients.get(id)
  }
  findPatientByRun(runBody: number) {
    return this.db.patients.where('runBody').equals(runBody).first()
  }
  listPatients() {
    return this.db.patients.orderBy('updatedAt').reverse().toArray()
  }
  async saveConsultation(c: Consultation) {
    await this.db.consultations.put(c)
  }
  getConsultation(id: string) {
    return this.db.consultations.get(id)
  }
  async listConsultations(patientId: string) {
    const list = await this.db.consultations.where('patientId').equals(patientId).toArray()
    return list.sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt))
  }

  async addPhoto(photo: Photo, image: Blob) {
    await this.db.transaction('rw', this.db.photos, this.db.photoImages, async () => {
      await this.db.photoImages.put({ id: photo.id, image })
      await this.db.photos.put(photo)
    })
  }
  async updatePhoto(photo: Photo) {
    await this.db.transaction('rw', this.db.photos, async () => {
      if (!(await this.db.photos.get(photo.id))) throw new Error('La foto no existe')
      await this.db.photos.put(photo)
    })
  }
  async listPhotos(consultationId: string) {
    const list = await this.db.photos.where('consultationId').equals(consultationId).toArray()
    return list.sort((a, b) => a.takenAt.localeCompare(b.takenAt))
  }
  async getPhotoImage(photoId: string) {
    return (await this.db.photoImages.get(photoId))?.image
  }

  close() {
    this.db.close()
  }
}
