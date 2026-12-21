import { describe, expect, it } from 'vitest'
import { MemoryStorage } from '../adapters/memory/MemoryStorage'
import { makeConsultation, makePatient } from '../test/storageContract'
import { matchQuickQuery, quickTarget, todaysConsultations } from './quickStart'

// RUNs ficticios: 12.345.678-5 y 15.432.109-8 existen; 17.654.321-3 es válido y no existe.
const maria = makePatient({ runBody: 12345678, name: 'María José Fuentes Soto' })
const andres = makePatient({ runBody: 15432109, name: 'Andrés Muñoz Pérez' })
const all = [maria, andres]

describe('inicio rápido: qué hacer con lo escrito', () => {
  it('sin nada escrito muestra los recientes', () => {
    expect(matchQuickQuery('  ', all)).toEqual({ kind: 'recientes', patients: all })
  })

  it('con el RUN completo de un paciente lo encuentra, con o sin puntos', () => {
    for (const q of ['12.345.678-5', '123456785', '12345678-5']) {
      const m = matchQuickQuery(q, all)
      expect(m.kind).toBe('encontrado')
      expect(quickTarget(m)).toBe(maria)
    }
  })

  it('con parte del RUN o sin dígito verificador muestra las coincidencias', () => {
    const m = matchQuickQuery('12345678', all)
    expect(m).toEqual({ kind: 'lista', patients: [maria] })
    expect(quickTarget(m)).toBe(maria)
    expect(matchQuickQuery('1', all)).toEqual({ kind: 'lista', patients: all })
    expect(quickTarget(matchQuickQuery('1', all))).toBeUndefined()
  })

  it('busca por nombre sin tildes ni mayúsculas', () => {
    expect(matchQuickQuery('munoz', all)).toEqual({ kind: 'lista', patients: [andres] })
    expect(matchQuickQuery('Pedro', all).kind).toBe('sinResultados')
  })

  it('un RUN válido que no existe abre el alta rápida', () => {
    const m = matchQuickQuery('17.654.321-3', all)
    expect(m.kind).toBe('nuevo')
    if (m.kind === 'nuevo') expect(m.run.formatted).toBe('17.654.321-3')
  })

  it('avisa si el dígito verificador no calza y espera si el RUN está incompleto', () => {
    expect(matchQuickQuery('17.654.321-4', all)).toEqual({ kind: 'invalido', patients: [], expectedDv: '3' })
    expect(matchQuickQuery('9', all).kind).toBe('incompleto')
  })
})

describe('consultas de hoy', () => {
  it('lista solo las de hoy del perfil activo, con su paciente', async () => {
    const store = new MemoryStorage()
    const mio = makePatient({ profileId: 'yo' })
    const ajeno = makePatient({ profileId: 'otro' })
    await store.savePatient(mio)
    await store.savePatient(ajeno)
    const hoy = makeConsultation(mio.id, { date: '2026-12-21', profileId: 'yo' })
    await store.saveConsultation(hoy)
    await store.saveConsultation(makeConsultation(mio.id, { date: '2026-12-20', profileId: 'yo' }))
    await store.saveConsultation(makeConsultation(ajeno.id, { date: '2026-12-21', profileId: 'otro' }))
    const items = await todaysConsultations(store, 'yo', new Date(2026, 11, 21, 10))
    expect(items).toEqual([{ consultation: hoy, patient: mio }])
  })
})
