import { describe, expect, it } from 'vitest'
import { salutationFor } from './salutation'

describe('saludo según el nombre (#131)', () => {
  it('usa el primer nombre, sin importar tildes ni mayúsculas', () => {
    for (const n of ['María José Soto', 'SOFÍA Muñoz', ' beatriz ', 'Ma. Elena Rojas', 'Ana-Luisa Díaz'])
      expect(salutationFor(n), n).toBe('Estimada')
    for (const n of ['José María Soto', 'ÁNGEL Muñoz', 'René Díaz', 'juan pablo'])
      expect(salutationFor(n), n).toBe('Estimado')
  })

  it('ante la duda no elige', () => {
    for (const n of ['Alexis Rojas', 'Noa Díaz', 'Ariel Soto', 'Xiomy Pérez', 'Paciente De Prueba', ''])
      expect(salutationFor(n), n).toBe('Estimado/a')
  })
})
