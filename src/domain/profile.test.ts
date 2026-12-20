import { describe, expect, it } from 'vitest'
import { parseProfiles, SIGNATURE_MAX_CHARS } from './profile'

const PNG = 'data:image/png;base64,iVBORw0KGgo='
const base = { id: 'p1', name: 'Dra. Prueba', createdAt: '', updatedAt: '' }

describe('firma del perfil (#58)', () => {
  it('guarda una firma PNG o JPEG válida y descarta lo demás', () => {
    expect(parseProfiles([{ ...base, signature: PNG }])[0].signature).toBe(PNG)
    expect(parseProfiles([{ ...base, signature: 'data:image/gif;base64,AAAA' }])[0]).not.toHaveProperty(
      'signature',
    )
    const huge = `data:image/png;base64,${'A'.repeat(SIGNATURE_MAX_CHARS)}`
    expect(parseProfiles([{ ...base, signature: huge }])[0]).not.toHaveProperty('signature')
  })
})
