import { describe, expect, it } from 'vitest'
import { attachmentsText, formatSize } from './consultation'

describe('adjuntos en el correo (#83)', () => {
  it('muestra el tamaño corto', () => {
    expect(formatSize(500)).toBe('1 KB')
    expect(formatSize(850 * 1024)).toBe('850 KB')
    expect(formatSize(3.5 * 1024 * 1024)).toBe('3,5 MB')
    expect(formatSize(38 * 1024 * 1024)).toBe('38 MB')
    expect(formatSize()).toBe('')
  })

  it('agrega un enlace por adjunto al final del mensaje', () => {
    expect(attachmentsText([])).toBe('')
    const a = { fileId: 'f', name: 'Video', link: 'https://x/f', source: 'celular' as const, addedAt: '' }
    expect(attachmentsText([a])).toBe('\n\nAdjuntos:\n- Video: https://x/f')
  })
})
