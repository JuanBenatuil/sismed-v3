import { act, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { MemoryStorage } from '../adapters/memory/MemoryStorage'
import { App } from './App'

afterEach(() => vi.restoreAllMocks())

async function registrar(user: ReturnType<typeof userEvent.setup>, run: string, name: string) {
  await user.click(screen.getByRole('button', { name: 'Paciente nuevo' }))
  await user.type(screen.getByLabelText('RUN'), run)
  await user.type(screen.getByLabelText('Nombre completo'), name)
  await user.click(screen.getByRole('button', { name: 'Guardar paciente' }))
}

describe('App', () => {
  it('muestra el menú y cambia de sección', async () => {
    const user = userEvent.setup()
    render(<App store={new MemoryStorage()} />)
    expect(await screen.findByRole('heading', { level: 1, name: 'Pacientes' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Ajustes' }))
    expect(screen.getByRole('heading', { level: 1, name: 'Ajustes' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Ajustes' })).toHaveAttribute('aria-current', 'page')
  })

  it('avisa sin bloquear cuando no hay conexión', async () => {
    const onLine = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(true)
    render(<App store={new MemoryStorage()} />)
    expect(await screen.findByText('Guardado solo en este equipo')).toBeInTheDocument()
    onLine.mockReturnValue(false)
    act(() => {
      window.dispatchEvent(new Event('offline'))
    })
    expect(screen.getByText(/Sin conexión\. Puedes seguir trabajando/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Paciente nuevo' })).toBeEnabled()
  })

  it('registra un paciente, lo busca y edita sus datos', async () => {
    const user = userEvent.setup()
    render(<App store={new MemoryStorage()} />)
    expect(await screen.findByText('Todavía no hay pacientes')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Paciente nuevo' }))
    await user.type(screen.getByLabelText('RUN'), '12.345.678-9')
    expect(screen.getByText('El dígito verificador debería ser 5')).toBeInTheDocument()
    await user.clear(screen.getByLabelText('RUN'))
    await user.type(screen.getByLabelText('RUN'), '123456785')
    expect(screen.getByText('RUN válido · 12.345.678-5')).toBeInTheDocument()
    await user.type(screen.getByLabelText('Nombre completo'), 'José Muñoz Vera')
    await user.click(screen.getByRole('button', { name: 'Guardar paciente' }))

    expect(await screen.findByRole('heading', { level: 1, name: 'José Muñoz Vera' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Editar datos' }))
    await user.type(screen.getByLabelText('Correo (para enviar el informe)'), 'jose@ejemplo.cl')
    await user.click(screen.getByRole('button', { name: 'Guardar cambios' }))
    expect(await screen.findByText('jose@ejemplo.cl')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Volver' }))
    await registrar(user, '9.876.543-3', 'Camila Fuentes')
    await user.click(await screen.findByRole('button', { name: 'Volver' }))
    await user.type(screen.getByLabelText('Buscar paciente'), 'jose')
    const list = await screen.findByRole('heading', { name: 'Resultados' })
    const section = list.closest('section')!
    expect(within(section).getByText('José Muñoz Vera')).toBeInTheDocument()
    expect(within(section).queryByText('Camila Fuentes')).not.toBeInTheDocument()
  })

  it('nombres largos no rompen la lista y la fecha se escribe en tres campos', async () => {
    const user = userEvent.setup()
    render(<App store={new MemoryStorage()} />)
    await screen.findByText('Todavía no hay pacientes')
    await user.click(screen.getByRole('button', { name: 'Paciente nuevo' }))
    await user.type(screen.getByLabelText('RUN'), '12.345.678-5')
    await user.type(screen.getByLabelText('Nombre completo'), 'A'.repeat(120))
    expect(screen.getByLabelText('Nombre completo')).toHaveValue('A'.repeat(80))
    await user.type(screen.getByLabelText('Día'), '5')
    await user.selectOptions(screen.getByLabelText('Mes'), 'marzo')
    await user.type(screen.getByLabelText('Año'), '2003')
    expect(screen.getByText(/^\d+ años$/)).toBeInTheDocument()
    await user.selectOptions(screen.getByLabelText('Previsión'), 'Otra')
    await user.type(screen.getByLabelText('¿Cuál previsión?'), 'Capredena')
    expect(screen.getByLabelText('Código de país')).toHaveValue('+56')
    await user.type(screen.getByLabelText('Número de teléfono'), '9 1234 5678')
    await user.click(screen.getByRole('button', { name: 'Guardar paciente' }))
    expect(await screen.findByText('Capredena')).toBeInTheDocument()
    expect(screen.getByText('+56 9 1234 5678')).toBeInTheDocument()
  })

  it('no deja duplicar un RUN y ofrece abrir la ficha existente', async () => {
    const user = userEvent.setup()
    render(<App store={new MemoryStorage()} />)
    await screen.findByText('Todavía no hay pacientes')
    await registrar(user, '12.345.678-5', 'José Muñoz')
    await user.click(await screen.findByRole('button', { name: 'Volver' }))
    await registrar(user, '12345678-5', 'Otra Persona')
    expect(await screen.findByText('Ya existe: José Muñoz')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Abrir ficha existente' }))
    expect(await screen.findByRole('heading', { level: 1, name: 'José Muñoz' })).toBeInTheDocument()
  })
})
