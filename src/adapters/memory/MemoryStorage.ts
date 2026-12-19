import type { Consultation } from '../../domain/consultation'
import type { Patient } from '../../domain/patient'
import type { StoragePort } from '../../ports/StoragePort'

/** Adaptador en memoria para tests y prototipos. No persiste nada. */
export class MemoryStorage implements StoragePort {
  private patients = new Map<string, Patient>()
  private consultations = new Map<string, Consultation>()

  async savePatient(patient: Patient) {
    const clash = [...this.patients.values()].find(
      (p) => p.runBody === patient.runBody && p.id !== patient.id,
    )
    if (clash) throw new Error(`Ya existe un paciente con el RUN ${patient.runBody}`)
    this.patients.set(patient.id, structuredClone(patient))
  }
  async getPatient(id: string) {
    const p = this.patients.get(id)
    return p && structuredClone(p)
  }
  async findPatientByRun(runBody: number) {
    const p = [...this.patients.values()].find((x) => x.runBody === runBody)
    return p && structuredClone(p)
  }
  async listPatients() {
    return [...this.patients.values()]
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
}
