import { profileInitials as initials } from '../domain/profile'
import { act, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest'
import { MemoryStorage } from '../adapters/memory/MemoryStorage'
import { seedProfile } from '../test/profiles'
import { App } from './App'

afterEach(() => vi.restoreAllMocks())

async function registrar(user: ReturnType<typeof userEvent.setup>, run: string, name: string) {
  await user.click(screen.getByRole('button', { name: 'Paciente nuevo' }))
  await user.type(screen.getByLabelText('RUN'), run)
  await user.type(screen.getByLabelText('Nombre completo'), name)
  await user.click(screen.getByRole('button', { name: 'Guardar paciente' }))
}

async function irAPacientes(user: ReturnType<typeof userEvent.setup>) {
  await user.click(await screen.findByRole('button', { name: 'Pacientes' }))
  await screen.findByRole('heading', { level: 1, name: 'Pacientes' })
}

beforeEach(() => {
  seedProfile()
})

describe('App', () => {
  it('muestra el menú y cambia de sección', async () => {
    const user = userEvent.setup()
    render(<App store={new MemoryStorage()} />)
    expect(await screen.findByRole('heading', { level: 1, name: 'Inicio' })).toBeInTheDocument()
    await irAPacientes(user)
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
    expect(screen.getByLabelText('Nueva consulta')).toBeEnabled()
  })

  it('registra un paciente, lo busca y edita sus datos', async () => {
    const user = userEvent.setup()
    render(<App store={new MemoryStorage()} />)
    await irAPacientes(user)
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
    await irAPacientes(user)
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
    await irAPacientes(user)
    await registrar(user, '12.345.678-5', 'José Muñoz')
    await user.click(await screen.findByRole('button', { name: 'Volver' }))
    await registrar(user, '12345678-5', 'Otra Persona')
    expect(await screen.findByText('Ya existe: José Muñoz')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Abrir ficha existente' }))
    expect(await screen.findByRole('heading', { level: 1, name: 'José Muñoz' })).toBeInTheDocument()
  })
})

describe('Inicio rápido (#64)', () => {
  it('con el RUN de un paciente y Enter va directo a las fotos', async () => {
    const user = userEvent.setup()
    const store = new MemoryStorage()
    render(<App store={store} />)
    await irAPacientes(user)
    await registrar(user, '12.345.678-5', 'José Muñoz')
    await user.click(await screen.findByRole('button', { name: 'Inicio' }))
    await user.type(await screen.findByLabelText('Nueva consulta'), '12345678-5{Enter}')
    expect(await screen.findByRole('list', { name: 'Pasos de la consulta' })).toBeInTheDocument()
    expect(await screen.findByTitle(/José Muñoz/)).toBeInTheDocument()
  })

  it('con un RUN nuevo pide nombre y correo y después va a las fotos', async () => {
    const user = userEvent.setup()
    const store = new MemoryStorage()
    render(<App store={store} />)
    await user.type(await screen.findByLabelText('Nueva consulta'), '12.345.678-9')
    expect(screen.getByText(/dígito verificador debería ser 5/)).toBeInTheDocument()
    await user.clear(screen.getByLabelText('Nueva consulta'))
    await user.type(screen.getByLabelText('Nueva consulta'), '12.345.678-5{Enter}')
    expect(screen.getByText('RUN 12.345.678-5 válido')).toBeInTheDocument()
    expect(screen.getByLabelText('Nombre completo')).toHaveFocus()
    await user.type(screen.getByLabelText('Correo (para enviar el informe)'), 'jose@ejemplo.cl')
    await user.click(screen.getByRole('button', { name: 'Guardar y tomar fotos' }))
    expect(await screen.findByText('Escribe el nombre del paciente')).toBeInTheDocument()
    await user.type(screen.getByLabelText('Nombre completo'), 'José Muñoz{Enter}')
    expect(await screen.findByRole('list', { name: 'Pasos de la consulta' })).toBeInTheDocument()
    const [p] = await store.listPatients()
    expect(p).toMatchObject({ runBody: 12345678, name: 'José Muñoz', email: 'jose@ejemplo.cl' })

    await user.click(screen.getByRole('button', { name: 'Inicio' }))
    const hoy = (await screen.findByRole('heading', { name: 'Hoy' })).closest('section')!
    expect(await within(hoy).findByText('José Muñoz')).toBeInTheDocument()
    expect(within(hoy).getByText('En curso')).toBeInTheDocument()
  })

  it('con un nombre que no existe pide el RUN y registra al paciente (#69, #70)', async () => {
    const user = userEvent.setup()
    const store = new MemoryStorage()
    render(<App store={store} />)
    await user.type(await screen.findByLabelText('Nueva consulta'), 'Ana Rojas{Enter}')
    expect(screen.getByLabelText('Nombre completo')).toHaveValue('Ana Rojas')
    expect(screen.getByLabelText('RUN')).toHaveFocus()
    await user.type(screen.getByLabelText('RUN'), '12.345.678-5')
    await user.selectOptions(screen.getByLabelText('Previsión'), 'Otra')
    await user.type(screen.getByLabelText('¿Cuál previsión?'), 'Seguro escolar')
    await user.click(screen.getByRole('button', { name: 'Guardar y tomar fotos' }))
    expect(await screen.findByRole('list', { name: 'Pasos de la consulta' })).toBeInTheDocument()
    const [p] = await store.listPatients()
    expect(p).toMatchObject({
      runBody: 12345678,
      name: 'Ana Rojas',
      insurance: 'Otra',
      insuranceOther: 'Seguro escolar',
    })
  })
})

describe('Perfiles', () => {
  it('sin perfil pide crear uno y después se puede cambiar o agregar otro', async () => {
    localStorage.clear()
    const user = userEvent.setup()
    render(<App store={new MemoryStorage()} />)
    expect(screen.getByRole('heading', { name: 'Crea tu perfil' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Crear perfil' }))
    expect(screen.getByText('Escribe el nombre del médico.')).toBeInTheDocument()
    await user.type(screen.getByLabelText('Nombre del médico'), 'Dra. Uno')
    await user.click(screen.getByRole('button', { name: 'Crear perfil' }))

    expect(await screen.findByRole('heading', { level: 1, name: 'Inicio' })).toBeInTheDocument()
    expect(screen.getByText('Dra. Uno')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Cambiar' }))

    expect(screen.getByRole('heading', { name: '¿Quién atiende hoy?' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /Agregar perfil/ }))
    await user.type(screen.getByLabelText('Agregar perfil'), 'Dr. Dos')
    await user.click(screen.getByRole('button', { name: 'Agregar' }))
    expect(await screen.findByText('Dr. Dos')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Cambiar' }))
    const list = within(screen.getByRole('list', { name: 'Perfiles' }))
    expect(list.getAllByRole('button')).toHaveLength(3)
    expect(list.getByRole('button', { name: /Agregar perfil/ })).toBeInTheDocument()
  })

  it('cada perfil ve solo sus pacientes (#55)', async () => {
    localStorage.clear()
    const user = userEvent.setup()
    render(<App store={new MemoryStorage()} />)
    await user.type(screen.getByLabelText('Nombre del médico'), 'Dra. Uno')
    await user.click(screen.getByRole('button', { name: 'Crear perfil' }))
    await irAPacientes(user)
    await registrar(user, '123456785', 'Paciente De Uno')
    await screen.findByRole('heading', { level: 1, name: 'Paciente De Uno' })

    await user.click(screen.getByRole('button', { name: 'Cambiar' }))
    await user.click(screen.getByRole('button', { name: /Agregar perfil/ }))
    await user.type(screen.getByLabelText('Agregar perfil'), 'Dr. Dos')
    await user.click(screen.getByRole('button', { name: 'Agregar' }))
    await irAPacientes(user)
    expect(await screen.findByText('Todavía no hay pacientes')).toBeInTheDocument()
    // El mismo RUN puede ser paciente de los dos médicos.
    await registrar(user, '123456785', 'Paciente De Dos')
    expect(await screen.findByRole('heading', { level: 1, name: 'Paciente De Dos' })).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Cambiar' }))
    await user.click(screen.getByRole('button', { name: /Dra\. Uno/ }))
    expect(await screen.findByText('Paciente De Uno')).toBeInTheDocument()
    expect(screen.queryByText('Paciente De Dos')).not.toBeInTheDocument()
  })

  it('usa el membrete guardado antes de los perfiles para crear el primero', async () => {
    localStorage.clear()
    localStorage.setItem(
      'sismed.letterhead',
      JSON.stringify({ name: 'Dra. Antigua', specialty: 'ORL', contact: '' }),
    )
    render(<App store={new MemoryStorage()} />)
    expect(await screen.findByRole('heading', { level: 1, name: 'Inicio' })).toBeInTheDocument()
    expect(screen.getByText('Dra. Antigua')).toBeInTheDocument()
  })

  it('en Ajustes edita el nombre y el membrete del perfil activo', async () => {
    const user = userEvent.setup()
    render(<App store={new MemoryStorage()} />)
    await user.click(screen.getByRole('button', { name: 'Ajustes' }))
    const name = screen.getByLabelText('Nombre del perfil')
    await user.clear(name)
    await user.type(name, 'Dra. Editada')
    await user.type(screen.getByLabelText('Especialidad'), 'Otorrinolaringología')
    await user.click(screen.getByRole('button', { name: 'Guardar perfil' }))
    expect(await screen.findByRole('heading', { name: 'Perfil de Dra. Editada' })).toBeInTheDocument()
    expect(JSON.parse(localStorage.getItem('sismed.profiles')!)[0].letterhead.specialty).toBe(
      'Otorrinolaringología',
    )
  })

  it('en Ajustes crea un diseño del PDF con rótulos propios (#57)', async () => {
    const user = userEvent.setup()
    render(<App store={new MemoryStorage()} />)
    await user.click(screen.getByRole('button', { name: 'Ajustes' }))
    await user.click(screen.getByRole('button', { name: 'Crear diseño' }))
    expect(screen.getByRole('heading', { level: 1, name: 'Diseño del PDF' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Guardar diseño' }))
    expect(screen.getByRole('alert')).toHaveTextContent('Ponle un nombre al diseño.')
    await user.type(screen.getByLabelText('Nombre del diseño'), 'Centro de prueba')
    await user.type(screen.getByLabelText('Rótulo del RUN en la ficha'), 'Historia')
    await user.click(screen.getByRole('button', { name: 'Guardar diseño' }))
    expect(await screen.findByRole('heading', { level: 1, name: 'Ajustes' })).toBeInTheDocument()
    expect(screen.getByLabelText('Diseño')).toHaveDisplayValue('Centro de prueba')
    const saved = JSON.parse(localStorage.getItem('sismed.profiles')!)[0]
    expect(saved.designs[0]).toMatchObject({ name: 'Centro de prueba', labels: { run: 'Historia' } })
    expect(saved.designId).toBe(saved.designs[0].id)
  })
})

describe('initials del perfil', () => {
  it('ignora el título y usa primer y último nombre', () => {
    expect(initials('Dr. Juan Benatuil')).toBe('JB')
    expect(initials('Dra. Ana María Rojas')).toBe('AR')
    expect(initials('Dra. Uno')).toBe('U')
    expect(initials('Dr.')).toBe('?')
  })
})
