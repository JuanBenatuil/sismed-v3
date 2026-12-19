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
      contact: '',
    })
  })
})
