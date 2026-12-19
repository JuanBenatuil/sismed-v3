import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { App } from './App'

afterEach(() => vi.restoreAllMocks())

describe('App', () => {
  it('muestra el menú y cambia de sección', async () => {
    render(<App />)
    expect(screen.getByRole('heading', { level: 1, name: 'Pacientes' })).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Ajustes' }))
    expect(screen.getByRole('heading', { level: 1, name: 'Ajustes' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Ajustes' })).toHaveAttribute('aria-current', 'page')
  })

  it('avisa sin bloquear cuando no hay conexión', () => {
    const onLine = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(true)
    render(<App />)
    expect(screen.getByText('Sin copia en la nube')).toBeInTheDocument()

    onLine.mockReturnValue(false)
    act(() => {
      window.dispatchEvent(new Event('offline'))
    })
    expect(screen.getByText(/Sin conexión\. Puedes seguir trabajando/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Consulta' })).toBeEnabled()
  })
})
