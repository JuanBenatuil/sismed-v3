import { describe, expect, it } from 'vitest'
import { fakeRuns } from '../test/fakeRun'
import { checkDigit, checkRun, formatRun } from './run'

describe('RUN', () => {
  it('calcula el dígito verificador, incluidos 0 y K', () => {
    expect(checkDigit(12345678)).toBe('5')
    expect(checkDigit(22111333)).toBe('0')
    expect(checkDigit(17222444)).toBe('K')
  })

  it('acepta el RUN con o sin puntos y guion, y k minúscula', () => {
    for (const input of ['12.345.678-5', '12345678-5', '123456785', ' 17.222.444-k ']) {
      expect(checkRun(input).valid).toBe(true)
    }
  })

  it('formatea con puntos y guion', () => {
    expect(formatRun(9876543)).toBe('9.876.543-3')
    expect(checkRun('123456785')).toMatchObject({ formatted: '12.345.678-5' })
  })

  it('explica por qué un RUN no sirve', () => {
    expect(checkRun('1')).toEqual({ valid: false, reason: 'incompleto' })
    expect(checkRun('12a45-5')).toEqual({ valid: false, reason: 'formato' })
    expect(checkRun('12.345.678-9')).toEqual({ valid: false, reason: 'verificador', expectedDv: '5' })
  })

  it('genera RUNs ficticios siempre válidos', () => {
    const runs = fakeRuns(50)
    expect(new Set(runs).size).toBe(50)
    for (const r of runs) expect(checkRun(r).valid).toBe(true)
  })
})
