import { describe, expect, it } from 'vitest'
import { cleanLetterhead, LETTERHEAD_LIMITS } from './letterhead'

describe('cleanLetterhead', () => {
  it('recorta espacios y largos, e ignora valores que no son texto', () => {
    const r = cleanLetterhead({
      name: '  Dra. Prueba  ',
      specialty: 'x'.repeat(500),
      contact: 3 as unknown as string,
    })
    expect(r).toEqual({
      name: 'Dra. Prueba',
      specialty: 'x'.repeat(LETTERHEAD_LIMITS.specialty),
      address: '',
      phone: '',
      email: '',
      contact: '',
    })
  })

  it('arma el pie con dirección, teléfono y correo', () => {
    const r = cleanLetterhead({
      address: ' Av. Ejemplo 123 ',
      email: 'ana@ejemplo.cl',
      contact: 'línea vieja',
    })
    expect(r.contact).toBe('Av. Ejemplo 123 · ana@ejemplo.cl')
  })

  it('reparte la línea de contacto de un perfil anterior sin perder nada', () => {
    const contact = 'Av. Ejemplo 123, Santiago · +56 9 1234 5678 · ana@ejemplo.cl'
    const r = cleanLetterhead({ contact })
    expect(r).toMatchObject({
      address: 'Av. Ejemplo 123, Santiago',
      phone: '+56 9 1234 5678',
      email: 'ana@ejemplo.cl',
      contact,
    })
    expect(cleanLetterhead({ contact: 'Fono 22 345, piso 2' }).address).toBe('Fono 22 345, piso 2')
  })
})
