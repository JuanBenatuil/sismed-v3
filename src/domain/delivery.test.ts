import { describe, expect, it } from 'vitest'
import { deliveryOf, type ThreadMessage } from './delivery'

const m = (kind: ThreadMessage['kind'], hour: number): ThreadMessage => ({
  kind,
  at: `2026-12-20T${String(hour).padStart(2, '0')}:00:00.000Z`,
})

describe('qué pasó con el informe enviado (#125)', () => {
  it('sin nada después del envío no se sabe', () => {
    expect(deliveryOf([m('propio', 10)])).toBeUndefined()
    expect(deliveryOf([])).toBeUndefined()
  })
  it('una respuesta prueba que llegó, aunque el médico haya contestado después', () => {
    expect(deliveryOf([m('propio', 10), m('respuesta', 12), m('propio', 13)])).toEqual({
      state: 'respondida',
      at: m('respuesta', 12).at,
    })
  })
  it('un rebote dice que no llegó', () => {
    expect(deliveryOf([m('propio', 10), m('rebote', 10)])?.state).toBe('rebotada')
  })
  it('una respuesta automática no cuenta', () => {
    expect(deliveryOf([m('propio', 10), m('automatico', 11)])).toBeUndefined()
  })
  it('al reenviar solo vale lo que pasó después, también en la conversación anterior', () => {
    const before = [m('propio', 8), m('respuesta', 9), m('rebote', 11)]
    expect(deliveryOf([m('propio', 10)], before)).toBeUndefined()
    expect(deliveryOf([m('propio', 10)], [...before, m('respuesta', 12)])?.state).toBe('respondida')
  })
})
