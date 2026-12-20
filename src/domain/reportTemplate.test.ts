import { describe, expect, it } from 'vitest'
import { cleanTemplates, DEFAULT_TEMPLATES, TEMPLATE_LIMITS } from './reportTemplate'

describe('plantillas de informe', () => {
  it('sin plantillas válidas usa la de nasofibroscopía', () => {
    expect(cleanTemplates(undefined)).toEqual(DEFAULT_TEMPLATES)
    expect(cleanTemplates([{ id: 'x', name: '   ', text: 'a' }])).toEqual(DEFAULT_TEMPLATES)
  })

  it('recorta nombre y texto a su máximo', () => {
    const [t] = cleanTemplates([{ id: 'x', name: 'A'.repeat(99), text: 'b'.repeat(30_000) }])
    expect(t.name).toHaveLength(TEMPLATE_LIMITS.name)
    expect(t.text).toHaveLength(TEMPLATE_LIMITS.text)
  })
})
