import { describe, expect, it } from 'vitest'
import { cleanLetterhead, LETTERHEAD_LIMITS, logoBytes } from './letterhead'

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
      contact: '',
      brand: '',
      tagline: '',
    })
  })

  it('acepta un logo PNG o JPEG en base64 y descarta lo demás', () => {
    const png = 'data:image/png;base64,iVBORw0KGgo='
    expect(cleanLetterhead({ logo: png }).logo).toBe(png)
    expect(cleanLetterhead({ logo: 'data:image/svg+xml;base64,PHN2Zz4=' }).logo).toBeUndefined()
    expect(cleanLetterhead({ logo: 'https://ejemplo.cl/logo.png' }).logo).toBeUndefined()
    expect(cleanLetterhead({ logo: `data:image/png;base64,${'A'.repeat(500_000)}` }).logo).toBeUndefined()
  })
})

describe('headerStyle', () => {
  it('solo acepta estilos conocidos', () => {
    expect(cleanLetterhead({ headerStyle: 'franja' }).headerStyle).toBe('franja')
    expect(cleanLetterhead({ headerStyle: 'otro' as never }).headerStyle).toBeUndefined()
  })
})

describe('logoBytes', () => {
  it('decodifica el data URL y reconoce el formato', () => {
    const r = logoBytes('data:image/jpeg;base64,/9j/')
    expect(r?.format).toBe('jpg')
    expect(Array.from(r!.bytes)).toEqual([0xff, 0xd8, 0xff])
  })
})
