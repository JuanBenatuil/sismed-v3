import { describe, expect, it } from 'vitest'
import { suggestSalutation } from './salutation'

describe('saludo sugerido por el nombre (#131)', () => {
  it('usa el primer nombre, sin importar tildes ni mayúsculas', () => {
    for (const n of ['María José Soto', 'SOFÍA Muñoz', ' beatriz ', 'Ma. Elena Rojas', 'Ana-Luisa Díaz'])
      expect(suggestSalutation(n), n).toBe('Estimada')
    for (const n of ['José María Soto', 'ÁNGEL Muñoz', 'René Díaz', 'juan pablo'])
      expect(suggestSalutation(n), n).toBe('Estimado')
  })

  it('ante la duda no sugiere', () => {
    for (const n of ['Alexis Rojas', 'Noa Díaz', 'Ariel Soto', 'Xiomy Pérez', 'Paciente De Prueba', ''])
      expect(suggestSalutation(n), n).toBeUndefined()
  })
})
