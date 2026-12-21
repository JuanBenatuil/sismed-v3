import { describe, expect, it } from 'vitest'
import { resumeStep, type Consultation } from './consultation'

const base = { id: 'c1' } as Consultation

describe('resumeStep', () => {
  it('usa el paso guardado', () => {
    expect(resumeStep({ ...base, lastStep: 2 }, true)).toBe(2)
    expect(resumeStep({ ...base, lastStep: 1 }, true)).toBe(1)
  })
  it('antigua: con fotos no abre la cámara', () => {
    expect(resumeStep(base, false)).toBe(1)
    expect(resumeStep(base, true)).toBe(2)
    expect(resumeStep({ ...base, reason: 'Disfonía' }, true)).toBe(3)
    expect(resumeStep({ ...base, sentAt: '2026-12-21T10:00:00Z' }, true)).toBe(4)
  })
})
