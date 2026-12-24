import { describe, expect, it } from 'vitest'
import { MemoryStorage } from '../adapters/memory/MemoryStorage'
import { makeConsultation, makePatient } from '../test/storageContract'
import {
  assignPatientOwners,
  registerPatient,
  searchPatients,
  setSalutation,
  updatePatient,
} from './patients'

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

  it('guarda el saludo y permite dejarlo sin elegir (#131)', async () => {
    const store = new MemoryStorage()
    const r = await registerPatient(store, { ...base, salutation: 'Estimado' })
    if (!r.ok) throw new Error()
    expect(r.patient.salutation).toBe('Estimado')
    await setSalutation(store, r.patient.id, 'Estimada', new Date('2030-01-01'))
    expect(await store.getPatient(r.patient.id)).toMatchObject({
      salutation: 'Estimada',
      email: 'jose@ejemplo.cl',
      updatedAt: '2030-01-01T00:00:00.000Z',
    })
    const sinElegir = await updatePatient(store, r.patient.id, { ...base, salutation: '' })
    if (!sinElegir.ok) throw new Error()
    expect(sinElegir.patient.salutation).toBeUndefined()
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

describe('pacientes por perfil (#55)', () => {
  const base = { run: '12.345.678-5', name: 'José Muñoz Vera' }

  it('cada perfil registra y busca solo los suyos; el mismo RUN puede estar en dos perfiles', async () => {
    const store = new MemoryStorage()
    const a = await registerPatient(store, base, new Date(), 'perfil-a')
    const b = await registerPatient(store, base, new Date(), 'perfil-b')
    expect(a.ok && a.patient.profileId).toBe('perfil-a')
    expect(b.ok).toBe(true)
    const again = await registerPatient(store, base, new Date(), 'perfil-a')
    expect(again.ok).toBe(false)
    await registerPatient(store, { run: '9.876.543-3', name: 'Camila Fuentes' }, new Date(), 'perfil-b')
    expect((await searchPatients(store, '', 'perfil-a')).map((p) => p.name)).toEqual(['José Muñoz Vera'])
    expect(await searchPatients(store, 'camila', 'perfil-a')).toHaveLength(0)
    expect(await searchPatients(store, '', 'perfil-b')).toHaveLength(2)
  })

  it('asigna los pacientes antiguos al perfil de su última consulta o al primer perfil', async () => {
    const store = new MemoryStorage()
    const profiles = [
      { id: 'perfil-b', createdAt: '2026-12-02T00:00:00.000Z' },
      { id: 'perfil-a', createdAt: '2026-12-01T00:00:00.000Z' },
    ]
    const conConsulta = makePatient()
    const sinConsulta = makePatient()
    await store.savePatient(conConsulta)
    await store.savePatient(sinConsulta)
    await store.saveConsultation(makeConsultation(conConsulta.id, { profileId: 'perfil-b' }))

    expect(await assignPatientOwners(store, profiles)).toBe(2)
    expect((await store.getPatient(conConsulta.id))?.profileId).toBe('perfil-b')
    expect(await store.getPatient(sinConsulta.id)).toEqual({ ...sinConsulta, profileId: 'perfil-a' })
    expect(await assignPatientOwners(store, profiles)).toBe(0)
  })

  it('si el RUN ya existe en ese perfil, el antiguo pasa al siguiente perfil', async () => {
    const store = new MemoryStorage()
    const profiles = [
      { id: 'perfil-a', createdAt: '2026-12-01T00:00:00.000Z' },
      { id: 'perfil-b', createdAt: '2026-12-02T00:00:00.000Z' },
    ]
    const nuevo = makePatient({ profileId: 'perfil-a' })
    const antiguo = makePatient({ runBody: nuevo.runBody })
    await store.savePatient(nuevo)
    await store.savePatient(antiguo)
    await assignPatientOwners(store, profiles)
    expect((await store.getPatient(antiguo.id))?.profileId).toBe('perfil-b')
  })

  it('sin perfiles no toca nada', async () => {
    const store = new MemoryStorage()
    const p = makePatient()
    await store.savePatient(p)
    expect(await assignPatientOwners(store, [])).toBe(0)
    expect(await store.getPatient(p.id)).toEqual(p)
  })
})
