import { describe, expect, it } from 'vitest'
import { sessionFromHash } from './session'

describe('enlace del QR (#83)', () => {
  it('solo acepta sesiones de subida de Google Drive', () => {
    const ok = 'https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&upload_id=abc'
    expect(sessionFromHash(`#${encodeURIComponent(ok)}`)).toBe(ok)
    expect(sessionFromHash(`#${encodeURIComponent('https://malo.example/upload')}`)).toBeUndefined()
    expect(sessionFromHash('')).toBeUndefined()
    expect(sessionFromHash('#%E0%A4%A')).toBeUndefined()
  })
})
