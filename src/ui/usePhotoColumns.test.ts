import { describe, expect, it } from 'vitest'
import { photoColumns } from './usePhotoColumns'

describe('photoColumns', () => {
  it('con pocas fotos en un monitor grande usa menos columnas, así se ven más grandes', () => {
    expect(photoColumns(6, 1126, 630)).toBe(3)
    expect(photoColumns(14, 1126, 630)).toBe(5)
  })

  it('una sola foto no ocupa todo el panel', () => {
    expect(photoColumns(1, 1126, 900)).toBe(2)
  })

  it('si no caben sin quedar muy chicas, deja que la grilla se desplace', () => {
    expect(photoColumns(40, 1126, 630)).toBeUndefined()
    expect(photoColumns(6, 337, 242)).toBeUndefined()
  })

  it('antes de medir la pantalla no decide nada', () => {
    expect(photoColumns(6, 0, 0)).toBeUndefined()
  })
})
