import { describe, expect, it } from 'vitest'
import { resumeStep } from './ConsultaScreen'
import type { Consultation } from '../../domain/consultation'

const base = { id: 'c1' } as Consultation

describe('resumeStep', () => {
  it('abre en Fotos si es nueva', () => expect(resumeStep(base)).toBe(1))
  it('abre en Informe si ya tiene motivo', () => expect(resumeStep({ ...base, reason: 'Disfonía' })).toBe(3))
  it('abre en Envío si ya se envió', () =>
    expect(resumeStep({ ...base, reason: 'x', sentAt: '2026-12-21T10:00:00Z' })).toBe(4))
})
