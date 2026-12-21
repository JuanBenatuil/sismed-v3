import { describe, expect, it } from 'vitest'
import { compressVideo, isVideo, targetHeight, VIDEO_PROFILE } from './compress'

describe('compressVideo', () => {
  it('reconoce videos por tipo o extensión', () => {
    expect(isVideo(new File([''], 'a.bin', { type: 'video/mp4' }))).toBe(true)
    expect(isVideo(new File([''], 'IMG_1.MOV'))).toBe(true)
    expect(isVideo(new File([''], 'informe.pdf', { type: 'application/pdf' }))).toBe(false)
  })

  it('limita el alto a 720 sin agrandar videos chicos', () => {
    expect(targetHeight(2160)).toBe(720)
    expect(targetHeight(1080)).toBe(720)
    expect(targetHeight(480)).toBe(480)
  })

  it('devuelve el original si es chico o el navegador no puede comprimir', async () => {
    const small = new File(['x'], 'v.mp4', { type: 'video/mp4' })
    expect(await compressVideo(small)).toEqual({ blob: small, compressed: false })
    const big = new File([new Uint8Array(VIDEO_PROFILE.skipBelowBytes + 1)], 'v.mp4', { type: 'video/mp4' })
    const r = await compressVideo(big) // jsdom no tiene WebCodecs
    expect(r.compressed).toBe(false)
    expect(r.blob).toBe(big)
  })
})
