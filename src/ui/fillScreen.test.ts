import { describe, expect, it, vi } from 'vitest'
import { fillScreen } from './fillScreen'

function fakeWindow(standalone: boolean, outer = { w: 800, h: 600 }) {
  return {
    matchMedia: (q: string) => ({ matches: standalone && q === '(display-mode: standalone)' }),
    screen: { availWidth: 1920, availHeight: 1040 },
    outerWidth: outer.w,
    outerHeight: outer.h,
    moveTo: vi.fn(),
    resizeTo: vi.fn(),
  } as unknown as Window & { moveTo: ReturnType<typeof vi.fn>; resizeTo: ReturnType<typeof vi.fn> }
}

describe('fillScreen', () => {
  it('estira la ventana de la app instalada a toda la pantalla', () => {
    const win = fakeWindow(true)
    fillScreen(win)
    expect(win.moveTo).toHaveBeenCalledWith(0, 0)
    expect(win.resizeTo).toHaveBeenCalledWith(1920, 1040)
  })

  it('no toca la ventana en una pestaña normal del navegador', () => {
    const win = fakeWindow(false)
    fillScreen(win)
    expect(win.resizeTo).not.toHaveBeenCalled()
  })

  it('no hace nada si ya ocupa toda la pantalla', () => {
    const win = fakeWindow(true, { w: 1920, h: 1040 })
    fillScreen(win)
    expect(win.resizeTo).not.toHaveBeenCalled()
  })

  it('no rompe si el navegador no deja cambiar el tamaño', () => {
    const win = fakeWindow(true)
    win.resizeTo.mockImplementation(() => {
      throw new Error('no permitido')
    })
    expect(() => fillScreen(win)).not.toThrow()
  })
})
