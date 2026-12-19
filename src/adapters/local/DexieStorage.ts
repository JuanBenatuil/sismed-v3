import Dexie, { type EntityTable } from 'dexie'
import type { Consultation } from '../../domain/consultation'
import type { Patient } from '../../domain/patient'
import type { StoragePort } from '../../ports/StoragePort'

/** Almacenamiento local en IndexedDB (siempre activo, ADR 0003/0004). */
export class DexieStorage implements StoragePort {
  private db: Dexie & {
    patients: EntityTable<Patient, 'id'>
    consultations: EntityTable<Consultation, 'id'>
  }

  constructor(name = 'sismed') {
    this.db = new Dexie(name) as DexieStorage['db']
    // v1. Para cambiar el esquema: agregar version(2) con su upgrade, nunca editar la v1.
    this.db.version(1).stores({
      patients: 'id, &runBody, updatedAt',
      consultations: 'id, patientId, date',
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

  close() {
    this.db.close()
  }
}
