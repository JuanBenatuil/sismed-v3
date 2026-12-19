import { describe, expect, it } from 'vitest'
import { parseBirthDate, splitBirthDate } from './birthDate'
import { joinPhone, splitPhone } from './phone'

const today = new Date(2026, 11, 19)

describe('fecha de nacimiento', () => {
  it('arma la fecha ISO desde día, mes y año', () => {
    expect(parseBirthDate({ day: '5', month: '3', year: '2003' }, today)).toEqual({
      ok: true,
      iso: '2003-03-05',
    })
    expect(parseBirthDate({ day: '', month: '', year: '' }, today)).toEqual({ ok: true })
  })
  it('rechaza fechas incompletas, inexistentes, futuras o muy antiguas', () => {
    expect(parseBirthDate({ day: '5', month: '', year: '2003' }, today)).toMatchObject({ ok: false })
    expect(parseBirthDate({ day: '31', month: '2', year: '2003' }, today)).toEqual({
      ok: false,
      error: 'Esa fecha no existe',
    })
    expect(parseBirthDate({ day: '1', month: '1', year: '2030' }, today)).toMatchObject({ ok: false })
    expect(parseBirthDate({ day: '1', month: '1', year: '1850' }, today)).toMatchObject({ ok: false })
    expect(parseBirthDate({ day: '1', month: '1', year: '03' }, today)).toMatchObject({ ok: false })
  })
  it('separa una fecha guardada para editarla', () => {
    expect(splitBirthDate('2003-03-05')).toEqual({ day: '5', month: '3', year: '2003' })
  })
})

describe('teléfono', () => {
  it('guarda el código de país junto al número', () => {
    expect(joinPhone('+56', ' 9 1234  5678 ')).toEqual({ ok: true, phone: '+56 9 1234 5678' })
    expect(joinPhone('54', '11 2345 6789')).toEqual({ ok: true, phone: '+54 11 2345 6789' })
    expect(joinPhone('+56', '')).toEqual({ ok: true })
  })
  it('rechaza letras, códigos raros y números muy cortos', () => {
    expect(joinPhone('+56', '9 12ab')).toMatchObject({ ok: false })
    expect(joinPhone('+5678', '912345678')).toMatchObject({ ok: false })
    expect(joinPhone('+56', '123')).toMatchObject({ ok: false })
  })
  it('separa un teléfono guardado', () => {
    expect(splitPhone('+56 9 1234 5678')).toEqual({ code: '+56', number: '9 1234 5678' })
    expect(splitPhone(undefined)).toEqual({ code: '+56', number: '' })
  })
})
