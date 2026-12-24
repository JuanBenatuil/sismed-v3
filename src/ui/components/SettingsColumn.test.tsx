import { act, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { SettingsColumn } from './SettingsColumn'

afterEach(() => vi.unstubAllGlobals())

it('avisa que hay más opciones solo mientras el final no esté a la vista', () => {
  let seen: (visible: boolean) => void = () => {}
  vi.stubGlobal(
    'IntersectionObserver',
    class {
      constructor(cb: (e: { isIntersecting: boolean }[]) => void) {
        seen = (isIntersecting) => act(() => cb([{ isIntersecting }]))
      }
      observe() {}
      disconnect() {}
    },
  )
  render(<SettingsColumn>Tarjetas</SettingsColumn>)
  const hint = screen.getByText('Más opciones abajo')
  expect(hint).toHaveClass('more-below--off')
  seen(false)
  expect(hint).not.toHaveClass('more-below--off')
  seen(true)
  expect(hint).toHaveClass('more-below--off')
})
