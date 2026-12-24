import { describe, expect, it } from 'vitest'
import { EMPTY_LETTERHEAD } from './letterhead'
import { cleanMail, DEFAULT_MAIL, fillMail, mailFieldsIn, mailValues } from './mail'

const dates = { short: '24 dic 2026', long: '24 de diciembre de 2026' }
const values = mailValues(
  { name: 'Marcela Fuentes Araya', runBody: 11111111 },
  { kind: 'Nasofibroscopía', reason: 'Disfonía' },
  { ...EMPTY_LETTERHEAD, name: 'Dra. Ana Pérez' },
  dates,
)
const message = (text: string, v = values) => fillMail({ subject: 'x', message: text }, v).text

describe('formato del correo (#120)', () => {
  it('sin editar nada sale el mismo correo de siempre', () => {
    expect(fillMail(DEFAULT_MAIL, values)).toEqual({
      subject: 'Informe de Nasofibroscopía del 24 dic 2026',
      text: 'Hola Marcela:\n\nLe adjunto el informe de su nasofibroscopía del 24 dic 2026.\n\nSaludos cordiales,\nDra. Ana Pérez',
    })
    expect(fillMail(DEFAULT_MAIL, { ...values, medico: '' }).text).toMatch(/Saludos cordiales,$/)
  })

  it('pone todos los datos y deja como texto lo que no conoce', () => {
    expect(message('{nombre_completo}, {run}, {fecha_completa}, {motivo} {hola} {')).toBe(
      'Marcela Fuentes Araya, 11.111.111-1, 24 de diciembre de 2026, Disfonía {hola} {',
    )
  })

  it('no vuelve a reemplazar lo que viene dentro de un dato', () => {
    expect(message('{motivo}', { ...values, motivo: '{run} $&' })).toBe('{run} $&')
  })

  it('el examen va con minúscula en medio de una frase, salvo siglas', () => {
    const v = { ...values, examen: 'Audiometría PEAT' }
    expect(message('Su {examen}. {examen} lista.\nExamen: {examen}\n{examen}', v)).toBe(
      'Su audiometría PEAT. Audiometría PEAT lista.\nExamen: Audiometría PEAT\nAudiometría PEAT',
    )
  })

  it('omite la línea de un dato vacío si era solo su rótulo, y en una frase quita solo el dato', () => {
    expect(message('Hola\nTeléfono: {telefono}\n{direccion}\nChao')).toBe('Hola\nChao')
    expect(message('Llame al {telefono}, si tiene dudas.')).toBe('Llame al, si tiene dudas.')
    expect(message('{medico} · {telefono}')).toBe('Dra. Ana Pérez')
    expect(message('{medico} · {telefono} · {run}')).toBe('Dra. Ana Pérez · 11.111.111-1')
  })

  it('pone solo «Estimada» o «Estimado» según el nombre (#131)', () => {
    expect(message('{saludo} {nombre}:')).toBe('Estimada Marcela:')
    const de = (name: string) =>
      mailValues({ name, runBody: 11111111 }, { kind: 'Examen' }, EMPTY_LETTERHEAD, dates)
    expect(message('{saludo} {nombre}:', de('Pedro Soto'))).toBe('Estimado Pedro:')
    expect(message('{saludo} {nombre}:', de('Alexis Soto'))).toBe('Estimado/a Alexis:')
  })

  it('dice qué datos usa', () => {
    expect(mailFieldsIn(DEFAULT_MAIL).map((f) => f.key)).toEqual(['examen', 'fecha', 'nombre', 'medico'])
  })

  it('limpia lo que viene de afuera y no guarda el formato de la app', () => {
    expect(cleanMail(undefined)).toBeUndefined()
    expect(cleanMail({ subject: 'a', message: 3 })).toBeUndefined()
    expect(cleanMail({ subject: '  ', message: 'b' })).toBeUndefined()
    expect(cleanMail(DEFAULT_MAIL)).toBeUndefined()
    expect(cleanMail({ ...DEFAULT_MAIL, signature: false })).toEqual({ ...DEFAULT_MAIL, signature: false })
    expect(cleanMail({ subject: 'a', message: 'b', signature: 'x' })).toEqual({ subject: 'a', message: 'b' })
    expect(cleanMail({ subject: 'Hola\r\nBcc: x', message: 'a\r\nb\n' })).toEqual({
      subject: 'Hola Bcc: x',
      message: 'a\nb',
    })
  })
})
