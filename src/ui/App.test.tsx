import { profileInitials as initials } from '../domain/profile'
import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest'
import { MemoryStorage } from '../adapters/memory/MemoryStorage'
import { localDate } from '../application/consultations'
import { seedProfile } from '../test/profiles'
import { fakeImage, makeConsultation, makePatient, makePhoto } from '../test/storageContract'
import { App } from './App'
import { formatDate } from './format'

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
    expect(screen.getByTitle(/^SisMed /)).toHaveTextContent(/^(dev|v\d+)$/)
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
    expect(screen.getByRole('button', { name: /Nueva consulta/ })).toBeEnabled()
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

describe('Inicio con Nueva consulta (#85)', () => {
  const nueva = (user: ReturnType<typeof userEvent.setup>) =>
    user.click(screen.getByRole('button', { name: /Nueva consulta/ }))

  it('un paciente nuevo: RUN, datos y directo a las fotos', async () => {
    const user = userEvent.setup()
    const store = new MemoryStorage()
    render(<App store={store} />)
    await screen.findByRole('heading', { level: 1, name: 'Inicio' })
    expect(screen.getByText('No hay consultas sin terminar.')).toBeInTheDocument()
    await nueva(user)
    expect(screen.getByRole('heading', { level: 1, name: 'Datos del paciente' })).toBeInTheDocument()
    expect(screen.getByLabelText('RUN')).toHaveFocus()
    await user.type(screen.getByLabelText('RUN'), '12.345.678-9')
    expect(await screen.findByText(/dígito verificador debería ser 5/)).toBeInTheDocument()
    await user.clear(screen.getByLabelText('RUN'))
    await user.type(screen.getByLabelText('RUN'), '12.345.678-5')
    expect(await screen.findByText('RUN válido. Paciente nuevo: completa sus datos.')).toBeInTheDocument()
    await user.keyboard('{Enter}')
    expect(screen.getByLabelText('Nombre completo')).toHaveFocus()
    await user.type(screen.getByLabelText('Correo (para enviar el informe)'), 'jose@ejemplo.cl')
    await user.click(screen.getByRole('button', { name: 'Siguiente: Fotos ›' }))
    expect(await screen.findByText('Escribe el nombre del paciente')).toBeInTheDocument()
    await user.type(screen.getByLabelText('Nombre completo'), 'José Muñoz{Enter}')
    expect(await screen.findByRole('list', { name: 'Pasos de la consulta' })).toBeInTheDocument()
    const [p] = await store.listPatients()
    expect(p).toMatchObject({ runBody: 12345678, name: 'José Muñoz', email: 'jose@ejemplo.cl' })

    await user.click(screen.getByRole('button', { name: 'Inicio' }))
    const lista = await screen.findByRole('list', { name: 'Consultas sin terminar' })
    expect(within(lista).getByText('José Muñoz')).toBeInTheDocument()
    expect(within(lista).getByText('Quedó en Fotos')).toBeInTheDocument()
  })

  it('un paciente que ya vino: rellena sus datos y ofrece seguir la consulta sin terminar', async () => {
    const user = userEvent.setup()
    const store = new MemoryStorage()
    render(<App store={store} />)
    await irAPacientes(user)
    await registrar(user, '12.345.678-5', 'José Muñoz')
    await user.click(await screen.findByRole('button', { name: 'Inicio' }))
    await nueva(user)
    await user.type(screen.getByLabelText('RUN'), '123456785')
    expect(await screen.findByText('RUN válido. Ya está registrado.')).toBeInTheDocument()
    expect(screen.getByLabelText('Nombre completo')).toHaveValue('José Muñoz')
    expect(screen.getByText('Este paciente ya vino antes.')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Siguiente: Fotos ›' }))
    await screen.findByRole('list', { name: 'Pasos de la consulta' })
    const [first] = await store.listOpenConsultations()

    // Vuelve: tiene una sin terminar. Se puede seguir esa o empezar otra.
    await user.click(screen.getByRole('button', { name: 'Inicio' }))
    await nueva(user)
    await user.type(screen.getByLabelText('RUN'), '12.345.678-5')
    await user.click(await screen.findByRole('button', { name: 'Seguir esa consulta' }))
    await screen.findByRole('list', { name: 'Pasos de la consulta' })
    expect(await store.listOpenConsultations()).toEqual([first])

    await user.click(screen.getByRole('button', { name: 'Inicio' }))
    await nueva(user)
    await user.type(screen.getByLabelText('RUN'), '12.345.678-5')
    await screen.findByText('Este paciente tiene una consulta sin terminar')
    await user.click(screen.getByRole('button', { name: 'Siguiente: Fotos ›' }))
    await screen.findByRole('list', { name: 'Pasos de la consulta' })
    expect(await store.listOpenConsultations()).toHaveLength(2)
  })

  it('la tecla N abre una consulta nueva y Cancelar vuelve a Inicio', async () => {
    const user = userEvent.setup()
    render(<App store={new MemoryStorage()} />)
    await screen.findByRole('heading', { level: 1, name: 'Inicio' })
    await user.keyboard('n')
    expect(await screen.findByRole('heading', { level: 1, name: 'Datos del paciente' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Cancelar' }))
    expect(await screen.findByRole('heading', { level: 1, name: 'Inicio' })).toBeInTheDocument()
  })

  it('en Datos del paciente ordena el RUN, avisa si falta el correo y lleva al primer error', async () => {
    const user = userEvent.setup()
    render(<App store={new MemoryStorage()} />)
    await nueva(user)
    await user.type(screen.getByLabelText('RUN'), '123456785')
    await user.tab()
    expect(screen.getByLabelText('RUN')).toHaveValue('12.345.678-5')
    expect(await screen.findByText(/^Sin correo no se puede enviar el informe/)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Siguiente: Fotos ›' }))
    expect(screen.getByLabelText('Nombre completo')).toHaveFocus()
    expect(screen.getByLabelText('Nombre completo')).toBeInvalid()
    await user.type(screen.getByLabelText('Correo (para enviar el informe)'), 'jose@ejemplo.cl')
    expect(screen.queryByText(/^Sin correo no se puede enviar/)).not.toBeInTheDocument()
  })

  it('en Pacientes, el clic abre la ficha, no una consulta', async () => {
    const user = userEvent.setup()
    render(<App store={new MemoryStorage()} />)
    await irAPacientes(user)
    await registrar(user, '12.345.678-5', 'José Muñoz')
    await user.click(await screen.findByRole('button', { name: 'Volver' }))
    await user.click(await screen.findByText('José Muñoz'))
    expect(await screen.findByRole('heading', { level: 1, name: 'José Muñoz' })).toBeInTheDocument()
    expect(
      screen.getByText('Todavía no tiene consultas. Usa “Nueva consulta” para empezar la primera.'),
    ).toBeInTheDocument()
  })

  it('en Terminadas se distingue la que no se envió', async () => {
    const store = new MemoryStorage()
    const now = new Date().toISOString()
    for (const [name, status] of [
      ['Ana Enviada', 'enviada'],
      ['Beto Pendiente', 'terminada'],
    ] as const) {
      const p = makePatient({ name })
      await store.savePatient(p)
      await store.saveConsultation(
        makeConsultation(p.id, { date: localDate(new Date()), status, finishedAt: now }),
      )
    }
    render(<App store={store} />)
    expect(await screen.findByRole('button', { name: /Beto Pendiente.*Terminada sin enviar/ })).toBeVisible()
    expect(screen.getByRole('button', { name: /Ana Enviada.*Enviada$/ })).toBeVisible()
  })

  it('Terminadas es un historial: la de otro día que se terminó hoy va primero (#124)', async () => {
    const user = userEvent.setup()
    const store = new MemoryStorage()
    const at = (daysAgo: number, hour: number) => {
      const d = new Date()
      d.setDate(d.getDate() - daysAgo)
      d.setHours(hour, 0, 0, 0)
      return d
    }
    const add = async (name: string, took: Date, finished: Date) => {
      const p = makePatient({ name })
      await store.savePatient(p)
      await store.saveConsultation(
        makeConsultation(p.id, {
          date: localDate(took),
          status: 'enviada',
          finishedAt: finished.toISOString(),
        }),
      )
    }
    await add('Ana Atrasada', at(2, 9), at(0, 0))
    for (let i = 1; i <= 30; i++) await add(`Paciente ${i}`, at(1, 9), at(1, 9))
    await add('Beto Antiguo', at(40, 9), at(40, 9))
    render(<App store={store} />)

    const first = (await screen.findAllByRole('button', { name: /Enviada$/ }))[0]
    expect(first).toHaveTextContent('Ana Atrasada')
    expect(first).toHaveTextContent(`Consulta del ${formatDate(localDate(at(2, 9)))}`)
    expect(screen.getByRole('heading', { level: 3, name: 'Hoy' })).toBeVisible()
    expect(screen.getByRole('heading', { level: 3, name: 'Ayer' })).toBeVisible()
    expect(screen.getByText('32 consultas')).toBeVisible()
    expect(screen.queryByText('Beto Antiguo')).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Ver anteriores' }))
    expect(screen.getByRole('button', { name: /Beto Antiguo/ })).toBeVisible()
    expect(screen.queryByRole('button', { name: 'Ver anteriores' })).not.toBeInTheDocument()
  })

  it('toda la fila de una sin terminar la abre, salvo Descartar', async () => {
    const user = userEvent.setup()
    const store = new MemoryStorage()
    const p = makePatient({ name: 'Ana Pendiente' })
    await store.savePatient(p)
    await store.saveConsultation(makeConsultation(p.id, { lastStep: 3 }))
    render(<App store={store} />)

    await user.click(await screen.findByRole('button', { name: 'Descartar la consulta de Ana Pendiente' }))
    await user.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Volver' }))
    expect(screen.getByRole('list', { name: 'Consultas sin terminar' })).toBeVisible()

    await user.click(screen.getByText('Quedó en Informe'))
    expect(await screen.findByRole('list', { name: 'Pasos de la consulta' })).toBeVisible()
  })

  it('descartar desde Inicio deja la lista vacía', async () => {
    const user = userEvent.setup()
    const store = new MemoryStorage()
    render(<App store={store} />)
    await screen.findByRole('heading', { level: 1, name: 'Inicio' })
    await nueva(user)
    await user.type(screen.getByLabelText('RUN'), '12.345.678-5')
    await user.type(screen.getByLabelText('Nombre completo'), 'José Muñoz')
    await user.click(screen.getByRole('button', { name: 'Siguiente: Fotos ›' }))
    await screen.findByRole('list', { name: 'Pasos de la consulta' })
    await user.click(screen.getByRole('button', { name: 'Inicio' }))
    await user.click(await screen.findByRole('button', { name: 'Descartar la consulta de José Muñoz' }))
    await user.click(
      within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Descartar consulta' }),
    )
    expect(await screen.findByText('No hay consultas sin terminar.')).toBeInTheDocument()
    expect(await store.listPatients()).toHaveLength(1)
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
    await irAPacientes(user)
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

  it('en Ajustes cambia tema y tamaño de letra y los recuerda', async () => {
    const user = userEvent.setup()
    render(<App store={new MemoryStorage()} />)
    await user.click(screen.getByRole('button', { name: 'Ajustes' }))
    await user.click(screen.getByRole('radio', { name: 'Oscuro' }))
    expect(document.documentElement.dataset.theme).toBe('dark')
    expect(localStorage.getItem('sismed.theme')).toBe('dark')
    await user.click(screen.getByRole('radio', { name: 'Claro' }))
    expect(document.documentElement.dataset.theme).toBe('light')
    vi.stubGlobal('matchMedia', () => ({ matches: true, addEventListener: () => {} }))
    await user.click(screen.getByRole('radio', { name: 'Automático' }))
    expect(document.documentElement.dataset.theme).toBe('dark')
    expect(localStorage.getItem('sismed.theme')).toBe('auto')
    vi.unstubAllGlobals()
    await user.click(screen.getByRole('radio', { name: 'Muy grande' }))
    expect(document.documentElement.dataset.text).toBe('xlarge')
    expect(localStorage.getItem('sismed.textSize')).toBe('xlarge')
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

  it('no pierde una plantilla sin guardar al cerrar la app (#102)', async () => {
    const user = userEvent.setup()
    const { unmount } = render(<App store={new MemoryStorage()} />)
    await user.click(screen.getByRole('button', { name: 'Plantillas' }))
    await user.click(screen.getByRole('button', { name: 'Agregar plantilla' }))
    await user.clear(screen.getByLabelText('Nombre del examen'))
    await user.type(screen.getByLabelText('Nombre del examen'), 'Otoscopía')
    unmount()

    render(<App store={new MemoryStorage()} />)
    await user.click(screen.getByRole('button', { name: 'Plantillas' }))
    expect(screen.getByLabelText('Nombre del examen')).toHaveValue('Otoscopía')
    expect(screen.getByText('Cambios sin guardar')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Guardar plantillas' }))
    expect(screen.queryByText('Cambios sin guardar')).not.toBeInTheDocument()
    expect(screen.getByLabelText('Nombre del examen')).toHaveValue('Otoscopía')

    await user.type(screen.getByLabelText('Nombre del examen'), ' izquierda')
    await user.click(screen.getByRole('button', { name: 'Descartar cambios' }))
    expect(screen.getByLabelText('Nombre del examen')).toHaveValue('Otoscopía')
  })

  it('en Plantillas se deshace y rehace el texto con botones', async () => {
    const user = userEvent.setup()
    render(<App store={new MemoryStorage()} />)
    await user.click(screen.getByRole('button', { name: 'Plantillas' }))
    const texto = await screen.findByRole('textbox', { name: 'Texto de la plantilla' })
    const original = texto.textContent
    const deshacer = screen.getByRole('button', { name: 'Deshacer' })
    expect(deshacer).toBeDisabled()
    await user.click(texto)
    await user.keyboard('nuevo')
    await user.click(deshacer)
    expect(texto.textContent).toBe(original)
    expect(screen.queryByText('Cambios sin guardar')).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Rehacer' }))
    expect(texto).toHaveTextContent('nuevo')
    expect(screen.getByText('Cambios sin guardar')).toBeInTheDocument()
  })

  describe('salir de Plantillas con cambios sin guardar (#118)', () => {
    const nombre = () => screen.getByLabelText('Nombre del examen')
    const ventana = () => screen.queryByRole('alertdialog', { name: 'Hay cambios sin guardar' })
    const elegir = (user: ReturnType<typeof userEvent.setup>, name: string) =>
      user.click(within(ventana()!).getByRole('button', { name }))
    const guardadas = () => JSON.parse(localStorage.getItem('sismed.profiles')!)[0].templates ?? []

    async function editar() {
      const user = userEvent.setup()
      render(<App store={new MemoryStorage()} />)
      await user.click(screen.getByRole('button', { name: 'Plantillas' }))
      const original = (nombre() as HTMLInputElement).value
      await user.type(nombre(), ' izquierda')
      return { user, original }
    }

    it('sin cambios no pregunta, ni al tocar la misma sección', async () => {
      const user = userEvent.setup()
      render(<App store={new MemoryStorage()} />)
      await user.click(screen.getByRole('button', { name: 'Plantillas' }))
      await irAPacientes(user)
      expect(ventana()).not.toBeInTheDocument()
      await user.click(screen.getByRole('button', { name: 'Plantillas' }))
      await user.type(nombre(), ' izquierda')
      await user.click(screen.getByRole('button', { name: 'Plantillas' }))
      expect(ventana()).not.toBeInTheDocument()
    })

    it('"Seguir editando" y Escape dejan todo como estaba', async () => {
      const { user, original } = await editar()
      await user.click(screen.getByRole('button', { name: 'Pacientes' }))
      expect(screen.getByRole('button', { name: 'Seguir editando' })).toHaveFocus()
      await elegir(user, 'Seguir editando')
      expect(ventana()).not.toBeInTheDocument()
      expect(nombre()).toHaveValue(`${original} izquierda`)
      await user.click(screen.getByRole('button', { name: 'Pacientes' }))
      await user.keyboard('{Escape}')
      expect(ventana()).not.toBeInTheDocument()
      expect(nombre()).toHaveValue(`${original} izquierda`)
      expect(screen.getByText('Cambios sin guardar')).toBeInTheDocument()
    })

    it('"Guardar y salir" guarda y va a la sección elegida', async () => {
      const { user, original } = await editar()
      await user.click(screen.getByRole('button', { name: 'Pacientes' }))
      await elegir(user, 'Guardar y salir')
      expect(await screen.findByRole('heading', { level: 1, name: 'Pacientes' })).toBeInTheDocument()
      expect(guardadas()[0].name).toBe(`${original} izquierda`)
      await user.click(screen.getByRole('button', { name: 'Plantillas' }))
      expect(screen.queryByText('Cambios sin guardar')).not.toBeInTheDocument()
    })

    it('"Descartar cambios" sale y vuelve a lo guardado', async () => {
      const { user, original } = await editar()
      await user.click(screen.getByRole('button', { name: 'Pacientes' }))
      await elegir(user, 'Descartar cambios')
      expect(await screen.findByRole('heading', { level: 1, name: 'Pacientes' })).toBeInTheDocument()
      await user.click(screen.getByRole('button', { name: 'Plantillas' }))
      expect(nombre()).toHaveValue(original)
      expect(screen.queryByText('Cambios sin guardar')).not.toBeInTheDocument()
    })

    it('si falta el nombre de otra plantilla, no sale y lleva a ese campo', async () => {
      const { user } = await editar()
      await user.click(screen.getByRole('button', { name: 'Agregar plantilla' }))
      await user.clear(nombre())
      await user.selectOptions(screen.getByLabelText('Plantilla'), screen.getAllByRole('option')[0])
      expect(nombre()).not.toHaveValue('')
      await user.click(screen.getByRole('button', { name: 'Pacientes' }))
      await elegir(user, 'Guardar y salir')
      expect(ventana()).not.toBeInTheDocument()
      expect(screen.getByRole('alert')).toHaveTextContent('Cada plantilla necesita el nombre del examen.')
      expect(nombre()).toHaveValue('')
      expect(nombre()).toHaveFocus()
    })

    it('también pregunta al cambiar de perfil y al conectar Google Drive', async () => {
      const { user } = await editar()
      await user.click(screen.getByRole('button', { name: 'Conectar Google Drive' }))
      expect(ventana()).toBeInTheDocument()
      await elegir(user, 'Seguir editando')
      await user.click(screen.getByRole('button', { name: 'Cambiar' }))
      await elegir(user, 'Descartar cambios')
      expect(screen.getByRole('heading', { name: '¿Quién atiende hoy?' })).toBeInTheDocument()
    })
  })

  it('no pierde el perfil ni el diseño sin guardar al cambiar de sección (#102)', async () => {
    const user = userEvent.setup()
    render(<App store={new MemoryStorage()} />)
    await user.click(screen.getByRole('button', { name: 'Ajustes' }))
    await user.type(screen.getByLabelText('Especialidad'), 'Otorrino')
    await irAPacientes(user)
    await user.click(screen.getByRole('button', { name: 'Ajustes' }))
    expect(screen.getByLabelText('Especialidad')).toHaveValue('Otorrino')
    expect(screen.getByText('Cambios sin guardar')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Guardar perfil' }))
    expect(screen.getByText('Guardado')).toBeInTheDocument()
    expect(screen.queryByText('Cambios sin guardar')).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Nuevo diseño' }))
    await user.type(screen.getByLabelText('Nombre del diseño'), 'A medias')
    await irAPacientes(user)
    await user.click(screen.getByRole('button', { name: 'Ajustes' }))
    expect(screen.getByLabelText('Nombre del diseño')).toHaveValue('A medias')
    await user.click(screen.getByRole('button', { name: 'Cancelar' }))
    await irAPacientes(user)
    await user.click(screen.getByRole('button', { name: 'Ajustes' }))
    expect(screen.getByRole('heading', { level: 1, name: 'Ajustes' })).toBeInTheDocument()
  })

  it('el formulario de nueva consulta queda hasta que se cancela, solo para su perfil (#102)', async () => {
    const user = userEvent.setup()
    render(<App store={new MemoryStorage()} />)
    await user.click(await screen.findByRole('button', { name: /Nueva consulta/ }))
    await user.type(screen.getByLabelText('RUN'), '123456785')
    await user.type(screen.getByLabelText('Nombre completo'), 'A Medias')
    await user.click(screen.getByRole('button', { name: 'Ajustes' }))
    await user.click(screen.getByRole('button', { name: 'Inicio' }))
    expect(screen.getByLabelText('Nombre completo')).toHaveValue('A Medias')

    await user.click(screen.getByRole('button', { name: 'Cambiar' }))
    await user.click(screen.getByRole('button', { name: /Agregar perfil/ }))
    await user.type(screen.getByLabelText('Agregar perfil'), 'Dr. Dos')
    await user.click(screen.getByRole('button', { name: 'Agregar' }))
    await user.click(await screen.findByRole('button', { name: /Nueva consulta/ }))
    expect(screen.getByLabelText('Nombre completo')).toHaveValue('')

    await user.click(screen.getByRole('button', { name: 'Cambiar' }))
    await user.click(screen.getAllByRole('button', { name: /Dr/ })[0])
    await user.click(await screen.findByRole('button', { name: /Nueva consulta/ }))
    expect(screen.getByLabelText('Nombre completo')).toHaveValue('A Medias')
    await user.click(screen.getByRole('button', { name: 'Cancelar' }))
    await user.click(screen.getByRole('button', { name: 'Inicio' }))
    expect(await screen.findByRole('heading', { level: 1, name: 'Inicio' })).toBeInTheDocument()
  })

  it('el formulario de paciente nuevo también queda hasta que se cancela (#102)', async () => {
    const user = userEvent.setup()
    render(<App store={new MemoryStorage()} />)
    await irAPacientes(user)
    await user.click(screen.getByRole('button', { name: 'Paciente nuevo' }))
    await user.type(screen.getByLabelText('Nombre completo'), 'A Medias')
    await user.click(screen.getByRole('button', { name: 'Ajustes' }))
    await user.click(screen.getByRole('button', { name: 'Pacientes' }))
    expect(screen.getByLabelText('Nombre completo')).toHaveValue('A Medias')
    await user.click(screen.getByRole('button', { name: 'Cancelar' }))
    await user.click(screen.getByRole('button', { name: 'Ajustes' }))
    await irAPacientes(user)
  })

  it('en Ajustes crea un diseño del PDF con rótulos propios (#57)', async () => {
    const user = userEvent.setup()
    render(<App store={new MemoryStorage()} />)
    await user.click(screen.getByRole('button', { name: 'Ajustes' }))
    await user.click(screen.getByRole('button', { name: 'Nuevo diseño' }))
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

    await user.click(screen.getByRole('button', { name: 'Quitar diseño' }))
    const dialog = screen.getByRole('alertdialog')
    await user.click(within(dialog).getByRole('button', { name: 'Quitar diseño' }))
    expect(screen.getByLabelText('Diseño')).toHaveDisplayValue('Básico')
    expect(screen.queryByRole('button', { name: 'Editar' })).not.toBeInTheDocument()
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

describe('Ficha del paciente', () => {
  it('cada consulta muestra su motivo y las fotos del informe', async () => {
    vi.stubGlobal(
      'URL',
      Object.assign(URL, { createObjectURL: () => 'blob:foto', revokeObjectURL: () => {} }),
    )
    const user = userEvent.setup()
    const store = new MemoryStorage()
    const p = makePatient({ name: 'José Muñoz' })
    await store.savePatient(p)
    const conFotos = makeConsultation(p.id, { reason: 'Disfonía de 1 año', status: 'enviada' })
    const sinElegir = makeConsultation(p.id, { date: '2026-12-18', reason: 'Control' })
    const importada = makeConsultation(p.id, {
      date: '2020-01-10',
      imported: { fileName: 'informe.pdf', hash: 'x' },
    })
    const sinEnviar = makeConsultation(p.id, {
      date: '2026-12-17',
      reason: 'Tinnitus',
      status: 'terminada',
      finishedAt: '2026-12-17T15:00:00.000Z',
    })
    for (const c of [conFotos, sinElegir, importada, sinEnviar]) await store.saveConsultation(c)
    for (let i = 0; i < 8; i++) await store.addPhoto(makePhoto(conFotos.id, { selected: i < 6 }), fakeImage())
    for (let i = 0; i < 2; i++)
      await store.addPhoto(makePhoto(sinElegir.id, { selected: false }), fakeImage())
    render(<App store={store} />)
    await irAPacientes(user)
    await user.click(await screen.findByRole('button', { name: /José Muñoz/ }))

    const fila = await screen.findByRole('button', { name: /Disfonía de 1 año.*Enviada/ })
    // Seis elegidas: se ven cuatro y se cuentan las otras dos.
    expect(await within(fila).findByText('+2')).toBeInTheDocument()
    await waitFor(() => expect(fila.querySelectorAll('img')).toHaveLength(4))
    expect(await screen.findByRole('button', { name: /Tinnitus.*Terminada sin enviar/ })).toBeInTheDocument()
    const abierta = screen.getByRole('button', { name: /Control.*Quedó en Informe/ })
    await waitFor(() => expect(abierta.querySelectorAll('img')).toHaveLength(2))
    expect(screen.getByRole('button', { name: /Importada/ }).querySelectorAll('img')).toHaveLength(0)
  })
})

describe('Saludo del paciente (#131)', () => {
  it('lo sugiere por el nombre, se cambia con un clic y queda en la ficha', async () => {
    const store = new MemoryStorage()
    const user = userEvent.setup()
    render(<App store={store} />)
    await irAPacientes(user)
    await user.click(screen.getByRole('button', { name: 'Paciente nuevo' }))
    await user.type(screen.getByLabelText('RUN'), '11.111.111-1')
    await user.type(screen.getByLabelText('Nombre completo'), 'María Prueba')
    const estimada = screen.getByRole('button', { name: 'Estimada' })
    expect(estimada).toHaveAttribute('aria-pressed', 'true')
    await user.click(screen.getByRole('button', { name: 'Estimado' }))
    expect(estimada).toHaveAttribute('aria-pressed', 'false')
    await user.click(screen.getByRole('button', { name: 'Guardar paciente' }))
    await waitFor(async () => expect((await store.listPatients())[0]?.salutation).toBe('Estimado'))
  })
})
