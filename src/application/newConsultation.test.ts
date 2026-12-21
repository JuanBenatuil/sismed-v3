import { describe, expect, it } from 'vitest'
import { MemoryStorage } from '../adapters/memory/MemoryStorage'
import { makeConsultation, makePatient } from '../test/storageContract'
import { lookupRun, saveAndStartConsultation } from './newConsultation'

// RUNs ficticios: 12.345.678-5 existe; 17.654.321-3 es válido y no existe.
const now = new Date(2026, 11, 21, 10)

describe('nueva consulta: datos del paciente (#85)', () => {
  it('reconoce RUN vacío, inválido, nuevo o de un paciente que ya vino', async () => {
    const store = new MemoryStorage()
    const p = makePatient({ runBody: 12345678, profileId: 'yo' })
    await store.savePatient(p)
    const vieja = makeConsultation(p.id, {
      status: 'enviada',
      date: '2026-03-14',
      finishedAt: '2026-03-14T15:00:00.000Z',
    })
    await store.saveConsultation(vieja)
    expect(await lookupRun(store, ' ', 'yo')).toEqual({ kind: 'vacio' })
    expect(await lookupRun(store, '12.345.678-0', 'yo')).toEqual({ kind: 'invalido', expectedDv: '5' })
    expect(await lookupRun(store, '17.654.321-3', 'yo')).toEqual({ kind: 'nuevo' })
    expect(await lookupRun(store, '12345678-5', 'otro')).toEqual({ kind: 'nuevo' })
    expect(await lookupRun(store, '12345678-5', 'yo')).toEqual({
      kind: 'existe',
      patient: p,
      last: vieja,
      open: undefined,
    })
    const abierta = makeConsultation(p.id, { date: '2026-12-21' })
    await store.saveConsultation(abierta)
    expect(await lookupRun(store, '12345678-5', 'yo')).toMatchObject({ open: abierta, last: vieja })
  })

  it('registra al paciente nuevo y crea la consulta', async () => {
    const store = new MemoryStorage()
    const r = await saveAndStartConsultation(
      store,
      { run: '17.654.321-3', name: 'Paciente Ficticio' },
      undefined,
      now,
      'yo',
    )
    expect(r.ok).toBe(true)
    if (!r.ok) return
    expect(r.patient).toMatchObject({ runBody: 17654321, profileId: 'yo' })
    expect(r.consultation).toMatchObject({ patientId: r.patient.id, status: 'borrador', profileId: 'yo' })
  })

  it('con un paciente que ya vino actualiza sus datos y crea otra aunque tenga una sin terminar', async () => {
    const store = new MemoryStorage()
    const p = makePatient({ runBody: 12345678, profileId: 'yo', phone: '+56 912345678' })
    await store.savePatient(p)
    const abierta = makeConsultation(p.id)
    await store.saveConsultation(abierta)
    const r = await saveAndStartConsultation(
      store,
      {
        run: '12.345.678-5',
        name: p.name,
        email: 'nuevo@correo.cl',
        phoneCode: '+56',
        phoneNumber: '912345678',
      },
      p,
      now,
      'yo',
    )
    expect(r.ok && r.consultation.id).not.toBe(abierta.id)
    expect(await store.getPatient(p.id)).toMatchObject({ email: 'nuevo@correo.cl', phone: '+56 912345678' })
    expect((await store.listConsultations(p.id)).length).toBe(2)
  })

  it('no crea nada si faltan datos', async () => {
    const store = new MemoryStorage()
    const r = await saveAndStartConsultation(store, { run: '17.654.321-3', name: '' }, undefined, now, 'yo')
    expect(r).toMatchObject({ ok: false, errors: { name: expect.any(String) } })
    expect(await store.listOpenConsultations()).toEqual([])
  })
})
