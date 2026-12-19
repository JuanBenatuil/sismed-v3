import { describe, expect, it } from 'vitest'
import { MemoryStorage } from '../adapters/memory/MemoryStorage'
import { registerPatient, searchPatients, updatePatient } from './patients'

const base = { run: '12.345.678-5', name: '  José   Muñoz Vera ', email: 'jose@ejemplo.cl' }

describe('pacientes', () => {
  it('registra un paciente con RUN válido y datos limpios', async () => {
    const store = new MemoryStorage()
    const r = await registerPatient(store, base)
    expect(r.ok).toBe(true)
    if (!r.ok) return
    expect(r.patient).toMatchObject({ runBody: 12345678, name: 'José Muñoz Vera', email: 'jose@ejemplo.cl' })
    expect(r.patient.phone).toBeUndefined()
  })

  it('rechaza RUN inválido, nombre vacío y correo malo, explicando cada uno', async () => {
    const r = await registerPatient(new MemoryStorage(), { run: '12.345.678-9', name: ' ', email: 'x@' })
    expect(r).toEqual({
      ok: false,
      errors: {
        run: 'RUN inválido: el dígito verificador debería ser 5',
        name: 'Escribe el nombre del paciente',
        email: 'Revisa el correo',
      },
    })
  })

  it('no duplica un RUN y devuelve el paciente existente', async () => {
    const store = new MemoryStorage()
    const first = await registerPatient(store, base)
    const again = await registerPatient(store, { ...base, run: '123456785', name: 'Otro' })
    expect(again).toMatchObject({ ok: false, existingId: first.ok ? first.patient.id : '' })
  })

  it('actualiza datos sin perder la fecha de creación', async () => {
    const store = new MemoryStorage()
    const r = await registerPatient(store, base, new Date('2026-01-01T00:00:00Z'))
    if (!r.ok) throw new Error()
    const u = await updatePatient(
      store,
      r.patient.id,
      { ...base, phoneNumber: '9 5555 0000' },
      new Date('2026-02-01T00:00:00Z'),
    )
    expect(u).toMatchObject({
      ok: true,
      patient: { phone: '+56 9 5555 0000', createdAt: '2026-01-01T00:00:00.000Z' },
    })
  })

  it('respeta los largos máximos para que la interfaz nunca se rompa', async () => {
    const r = await registerPatient(new MemoryStorage(), { ...base, name: 'A'.repeat(81) })
    expect(r).toMatchObject({ ok: false, errors: { name: 'Máximo 80 caracteres' } })
  })

  it('guarda la previsión "Otra" escrita a mano, fecha y teléfono con código', async () => {
    const r = await registerPatient(new MemoryStorage(), {
      ...base,
      insurance: 'Otra',
      insuranceOther: ' Capredena ',
      birth: { day: '5', month: '3', year: '2003' },
      phoneCode: '+54',
      phoneNumber: '11 2345 6789',
    })
    expect(r).toMatchObject({
      ok: true,
      patient: { insuranceOther: 'Capredena', birthDate: '2003-03-05', phone: '+54 11 2345 6789' },
    })
  })

  it('busca por RUN en cualquier formato y por nombre sin tildes', async () => {
    const store = new MemoryStorage()
    await registerPatient(store, base)
    await registerPatient(store, { run: '9.876.543-3', name: 'Camila Fuentes' })
    for (const q of ['12345678', '12.345.678-5', '345.678', 'jose', 'MUÑOZ']) {
      expect(
        (await searchPatients(store, q)).map((p) => p.name),
        q,
      ).toEqual(['José Muñoz Vera'])
    }
    expect(await searchPatients(store, '')).toHaveLength(2)
    expect(await searchPatients(store, 'nadie')).toHaveLength(0)
  })
})
