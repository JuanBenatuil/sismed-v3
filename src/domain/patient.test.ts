import { describe, expect, it } from 'vitest'
import { ageOn, initials, isValidEmail, normalizeText } from './patient'

describe('paciente', () => {
  it('normaliza texto para buscar sin tildes ni mayúsculas', () => {
    expect(normalizeText('  José   Muñoz ')).toBe('jose munoz')
  })
  it('calcula la edad según si ya pasó el cumpleaños', () => {
    expect(ageOn('1990-12-20', new Date(2026, 11, 19))).toBe(35)
    expect(ageOn('1990-12-19', new Date(2026, 11, 19))).toBe(36)
  })
  it('saca iniciales y valida correos', () => {
    expect(initials('camila fuentes soto')).toBe('CF')
    expect(isValidEmail('a@b.cl')).toBe(true)
    expect(isValidEmail('a@b')).toBe(false)
  })
})
