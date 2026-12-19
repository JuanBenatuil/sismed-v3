import { describe, expect, it } from 'vitest'
import type { Consultation } from '../domain/consultation'
import type { Patient } from '../domain/patient'
import type { StoragePort } from '../ports/StoragePort'

let n = 0
export function makePatient(over: Partial<Patient> = {}): Patient {
  n++
  const now = new Date(Date.UTC(2026, 0, 1, 0, 0, n)).toISOString()
  return {
    id: crypto.randomUUID(),
    runBody: 10_000_000 + n,
    name: `Paciente Ficticio ${n}`,
    createdAt: now,
    updatedAt: now,
    ...over,
  }
}

export function makeConsultation(patientId: string, over: Partial<Consultation> = {}): Consultation {
  const now = new Date().toISOString()
  return {
    id: crypto.randomUUID(),
    patientId,
    date: '2026-12-19',
    kind: 'Nasofibroscopía',
    status: 'borrador',
    createdAt: now,
    updatedAt: now,
    ...over,
  }
}

/** Batería que todo adaptador de StoragePort debe pasar (ADR 0003). */
export function storageContract(name: string, makeStore: () => StoragePort) {
  describe(`StoragePort: ${name}`, () => {
    it('guarda y lee un paciente', async () => {
      const store = makeStore()
      const p = makePatient({ email: 'ficticio@ejemplo.cl' })
      await store.savePatient(p)
      expect(await store.getPatient(p.id)).toEqual(p)
      expect(await store.findPatientByRun(p.runBody)).toEqual(p)
      expect(await store.getPatient('no-existe')).toBeUndefined()
    })

    it('actualiza en vez de duplicar', async () => {
      const store = makeStore()
      const p = makePatient()
      await store.savePatient(p)
      await store.savePatient({ ...p, name: 'Nombre Nuevo' })
      const all = await store.listPatients()
      expect(all).toHaveLength(1)
      expect(all[0].name).toBe('Nombre Nuevo')
    })

    it('rechaza dos pacientes con el mismo RUN', async () => {
      const store = makeStore()
      const p = makePatient()
      await store.savePatient(p)
      await expect(store.savePatient(makePatient({ runBody: p.runBody }))).rejects.toThrow()
    })

    it('lista pacientes por actualización más reciente', async () => {
      const store = makeStore()
      const a = makePatient({ updatedAt: '2026-01-01T00:00:00.000Z' })
      const b = makePatient({ updatedAt: '2026-03-01T00:00:00.000Z' })
      await store.savePatient(a)
      await store.savePatient(b)
      expect((await store.listPatients()).map((p) => p.id)).toEqual([b.id, a.id])
    })

    it('guarda consultas y las lista por paciente, más recientes primero', async () => {
      const store = makeStore()
      const p = makePatient()
      const vieja = makeConsultation(p.id, { date: '2026-06-18' })
      const nueva = makeConsultation(p.id, { date: '2026-12-12' })
      await store.saveConsultation(vieja)
      await store.saveConsultation(nueva)
      await store.saveConsultation(makeConsultation('otro'))
      expect(await store.getConsultation(nueva.id)).toEqual(nueva)
      expect((await store.listConsultations(p.id)).map((c) => c.id)).toEqual([nueva.id, vieja.id])
    })
  })
}
