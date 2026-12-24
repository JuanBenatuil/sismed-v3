import Dexie, { type EntityTable } from 'dexie'
import { isFinished, type Consultation, type Photo } from '../../domain/consultation'
import type { Patient } from '../../domain/patient'
import type { StoragePort } from '../../ports/StoragePort'

/** Almacenamiento local en IndexedDB (siempre activo, ADR 0003/0004). */
export class DexieStorage implements StoragePort {
  private db: Dexie & {
    patients: EntityTable<Patient, 'id'>
    consultations: EntityTable<Consultation, 'id'>
    photos: EntityTable<Photo, 'id'>
    photoImages: EntityTable<{ id: string; image: Blob }, 'id'>
    reportFiles: EntityTable<{ id: string; pdf: Blob }, 'id'>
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
    // v3: cada perfil tiene sus pacientes (#55). El RUN pasa a ser único dentro de cada perfil.
    // (Los pacientes sin perfil no entran al índice compuesto; se les asigna uno al abrir la app.)
    this.db.version(3).stores({
      patients: 'id, runBody, updatedAt, profileId, &[profileId+runBody]',
    })
    // v4: PDF de los informes importados (#62), por id de consulta.
    this.db.version(4).stores({
      reportFiles: 'id',
    })
  }

  async savePatient(patient: Patient) {
    await this.db.patients.put(patient)
  }
  getPatient(id: string) {
    return this.db.patients.get(id)
  }
  findPatientByRun(runBody: number, profileId?: string) {
    return this.db.patients
      .where('runBody')
      .equals(runBody)
      .filter((p) => p.profileId === profileId)
      .first()
  }
  listPatients(profileId?: string) {
    const all = this.db.patients.orderBy('updatedAt').reverse()
    return (profileId === undefined ? all : all.filter((p) => p.profileId === profileId)).toArray()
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

  async listFinishedConsultations() {
    const list = await this.db.consultations.filter(isFinished).toArray()
    return list.sort((a, b) => b.finishedAt!.localeCompare(a.finishedAt!))
  }

  async listSentConsultations(since: string) {
    const list = await this.db.consultations.filter((c) => Boolean(c.sentAt && c.sentAt >= since)).toArray()
    return list.sort((a, b) => b.sentAt!.localeCompare(a.sentAt!))
  }

  async listOpenConsultations() {
    const list = await this.db.consultations.filter((c) => !isFinished(c) && !c.imported).toArray()
    return list.sort((a, b) => b.createdAt.localeCompare(a.createdAt))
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
  async deletePhoto(photoId: string) {
    await this.db.transaction('rw', this.db.photos, this.db.photoImages, async () => {
      await this.db.photos.delete(photoId)
      await this.db.photoImages.delete(photoId)
    })
  }

  async deleteConsultation(id: string) {
    const { consultations, photos, photoImages, reportFiles } = this.db
    await this.db.transaction('rw', [consultations, photos, photoImages, reportFiles], async () => {
      const ids = (await photos.where('consultationId').equals(id).primaryKeys()) as string[]
      await photos.bulkDelete(ids)
      await photoImages.bulkDelete(ids)
      await reportFiles.delete(id)
      await consultations.delete(id)
    })
  }

  close() {
    this.db.close()
  }

  async saveReportFile(consultationId: string, pdf: Blob) {
    await this.db.reportFiles.put({ id: consultationId, pdf })
  }
  async getReportFile(consultationId: string) {
    return (await this.db.reportFiles.get(consultationId))?.pdf
  }
}
