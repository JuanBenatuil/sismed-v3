import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it } from 'vitest'
import { MemoryStorage } from '../../adapters/memory/MemoryStorage'
import { reportPhotos } from '../../domain/consultation'
import { makePatient } from '../../test/storageContract'
import { seedProfile } from '../../test/profiles'
import { MemoryCloud } from '../../adapters/memory/MemoryCloud'
import { MemorySyncState } from '../../adapters/memory/MemorySyncState'
import { SyncingStorage } from '../../application/backup'
import type { OutgoingMail } from '../../ports/MailPort'
import { fakeAuth } from '../../test/fakeAuth'
import { App } from '../App'
import { BackupController } from '../backup'
import { notifyDataChanged } from '../storage'

/** Selecciona todo el texto del editor y lo borra. */
async function borrarTodo(user: ReturnType<typeof userEvent.setup>, el: HTMLElement) {
  await user.click(el)
  await user.keyboard('{Control>}a{/Control}{Backspace}')
}

const img = (name: string) => new File([name], `${name}.jpg`, { type: 'image/jpeg' })

async function abrirConsulta(store: MemoryStorage) {
  const user = userEvent.setup()
  const p = makePatient({ name: 'Paciente De Prueba' })
  await store.savePatient(p)
  render(<App store={store} />)
  await user.click(await screen.findByRole('button', { name: 'Pacientes' }))
  await user.click(await screen.findByText('Paciente De Prueba'))
  await user.click(await screen.findByRole('button', { name: 'Nueva consulta' }))
  await screen.findByRole('list', { name: 'Pasos de la consulta' })
  return { user, p }
}

beforeEach(() => {
  seedProfile()
})

describe('Consulta', () => {
  it('sin cámara avisa y permite agregar fotos desde archivo', async () => {
    const store = new MemoryStorage()
    const { user } = await abrirConsulta(store)
    expect(screen.getByRole('alert')).toHaveTextContent('Este navegador no permite usar cámaras.')
    expect(screen.getByRole('button', { name: 'Capturar foto' })).toBeDisabled()

    await user.upload(screen.getByLabelText('Agregar desde archivo'), [img('a'), img('b'), img('c')])
    expect(await screen.findByText('3 de 3 para el informe')).toBeInTheDocument()
    // La más reciente queda primera en la lista (#67).
    const fotos = screen.getAllByRole('button', { name: /^Foto \d/ }).map((b) => b.getAttribute('aria-label'))
    expect(fotos).toEqual(['Foto 3', 'Foto 2', 'Foto 1'])
    // La última agregada se destaca como confirmación (#76).
    expect(screen.getByRole('button', { name: 'Foto 3' })).toHaveTextContent('Recién tomada')
    expect(screen.getAllByText('Recién tomada')).toHaveLength(1)

    await user.click(screen.getByRole('button', { name: 'Foto 1' }))
    expect(await screen.findByText('2 de 3 para el informe')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Foto 1' })).toHaveAttribute('aria-pressed', 'false')

    await user.click(screen.getByRole('button', { name: 'Quitar todas' }))
    expect(await screen.findByText('0 de 3 para el informe')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Seleccionar todas' }))
    expect(await screen.findByText('3 de 3 para el informe')).toBeInTheDocument()
    // Los pasos también se pueden cliquear para ir y volver.
    const pasos = screen.getByRole('list', { name: 'Pasos de la consulta' })
    await user.click(within(pasos).getByRole('button', { name: 'Informe' }))
    expect(await screen.findByLabelText('Texto del informe')).toBeInTheDocument()
    expect(within(pasos).getByRole('button', { name: 'Informe' })).toHaveAttribute('aria-current', 'step')
    await user.click(within(pasos).getByRole('button', { name: 'Fotos' }))
    expect(await screen.findByText('3 de 3 para el informe')).toBeInTheDocument()
  })

  it('escribe el informe con autoguardado, ordena y rotula las fotos', async () => {
    const store = new MemoryStorage()
    const { user, p } = await abrirConsulta(store)
    await user.upload(screen.getByLabelText('Agregar desde archivo'), [img('a'), img('b')])
    await screen.findByText('2 de 2 para el informe')
    await user.click(screen.getByRole('button', { name: 'Siguiente: Informe ›' }))

    const texto = screen.getByRole('textbox', { name: 'Texto del informe' })
    expect(texto).toHaveTextContent('Fosas nasales:')
    expect(within(texto).getByRole('heading', { name: 'Hallazgos' })).toBeInTheDocument()
    await borrarTodo(user, texto)
    await user.type(texto, 'Mucosa normal.')
    const [c] = await store.listConsultations(p.id)
    await waitFor(async () => expect((await store.getConsultation(c.id))?.report).toBe('Mucosa normal.'))
    // Negrita desde la barra: se guarda con su marca, sin HTML.
    await user.click(screen.getByRole('button', { name: 'Negrita' }))
    await user.keyboard(' Sin lesiones.')
    await waitFor(async () =>
      expect((await store.getConsultation(c.id))?.report).toBe('Mucosa normal.** Sin lesiones.**'),
    )
    expect(await screen.findByText('Guardado en este equipo')).toBeInTheDocument()

    const [a, b] = reportPhotos(await store.listPhotos(c.id))
    await user.click(screen.getByRole('button', { name: 'Bajar foto 1' }))
    await waitFor(async () =>
      expect(reportPhotos(await store.listPhotos(c.id)).map((x) => x.id)).toEqual([b.id, a.id]),
    )

    const rotulo = screen.getByLabelText('Rótulo de la foto 1')
    await user.type(rotulo, 'Cuerdas vocales')
    await user.tab()
    await waitFor(async () =>
      expect((await store.listPhotos(c.id)).find((x) => x.id === b.id)?.label).toBe('Cuerdas vocales'),
    )
  })

  it('muestra el texto que llega de otro PC si aquí no hay cambios sin guardar (#75)', async () => {
    const store = new MemoryStorage()
    const { user, p } = await abrirConsulta(store)
    await user.click(screen.getByRole('button', { name: 'Siguiente: Informe ›' }))
    const texto = screen.getByRole('textbox', { name: 'Texto del informe' })
    const [c] = await store.listConsultations(p.id)
    // Llega de la nube una versión más nueva, escrita en el otro PC.
    await store.saveConsultation({
      ...c,
      report: 'Escrito en el otro computador',
      reason: 'Control',
      updatedAt: new Date(Date.parse(c.updatedAt) + 60_000).toISOString(),
    })
    notifyDataChanged()
    await waitFor(() => expect(texto).toHaveTextContent('Escrito en el otro computador'))
    expect(screen.getByLabelText(/Motivo|Comentario/)).toHaveValue('Control')
  })

  it('genera el PDF con vista previa y descarga', async () => {
    const store = new MemoryStorage()
    const { user } = await abrirConsulta(store)
    await user.click(screen.getByRole('button', { name: 'Siguiente: Informe ›' }))
    await user.click(screen.getByRole('button', { name: 'Siguiente: PDF y envío ›' }))
    expect(await screen.findByTitle('Vista previa del PDF')).toBeInTheDocument()
    const link = screen.getByRole('link', { name: 'Descargar PDF' })
    expect(link.getAttribute('download')).toMatch(/^Informe .*Paciente De Prueba .*\.pdf$/)
    expect(screen.getByText('El PDF va sin membrete. Complétalo en Ajustes.')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: '‹ Atrás: Informe' }))
    expect(screen.getByLabelText('Texto del informe')).toBeInTheDocument()
  })

  it('al volver a la ficha la consulta aparece en curso y se puede retomar', async () => {
    const store = new MemoryStorage()
    const { user } = await abrirConsulta(store)
    await user.click(screen.getByRole('button', { name: 'Volver' }))
    const lista = await screen.findByText('En curso')
    expect(lista).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Continuar consulta' }))
    expect(await screen.findByRole('list', { name: 'Pasos de la consulta' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Volver' }))
    await screen.findByText('En curso')
    expect(within(screen.getByRole('main')).getAllByText('En curso')).toHaveLength(1)
  })

  it('el menú Consulta vuelve a la última consulta abierta', async () => {
    const store = new MemoryStorage()
    const { user } = await abrirConsulta(store)
    await user.click(screen.getByRole('button', { name: 'Pacientes' }))
    await user.click(screen.getByRole('button', { name: 'Consulta' }))
    expect(await screen.findByRole('list', { name: 'Pasos de la consulta' })).toBeInTheDocument()
  })
})

describe('Enviar por correo', () => {
  it('deja el correo en la bandeja de salida, lo envía con el PDF y marca la consulta', async () => {
    const sync = new MemorySyncState()
    const local = new MemoryStorage()
    const store = new SyncingStorage(local, sync)
    const auth = fakeAuth()
    await auth.connect()
    const sent: OutgoingMail[] = []
    const backup = new BackupController({
      store,
      local,
      sync,
      cloud: new MemoryCloud(),
      mail: { send: async (m) => void sent.push(m) },
      auth,
      profiles: { list: () => [], merge: () => {} },
    })
    const user = userEvent.setup()
    const p = makePatient({ name: 'Paciente De Prueba', email: 'paciente@ejemplo.cl' })
    await local.savePatient(p)
    render(<App store={store} backup={backup} />)
    await user.click(await screen.findByRole('button', { name: 'Pacientes' }))
    await user.click(await screen.findByRole('button', { name: 'Pacientes' }))
    await user.click(await screen.findByText('Paciente De Prueba'))
    await user.click(await screen.findByRole('button', { name: 'Nueva consulta' }))
    await user.click(await screen.findByRole('button', { name: 'Siguiente: Informe ›' }))
    await user.click(screen.getByRole('button', { name: 'Siguiente: PDF y envío ›' }))
    await screen.findByTitle('Vista previa del PDF')

    expect(screen.getByLabelText('Correo del paciente')).toHaveValue('paciente@ejemplo.cl')
    expect((screen.getByLabelText('Mensaje') as HTMLTextAreaElement).value).toContain('Hola Paciente:')
    await user.clear(screen.getByLabelText('Correo del paciente'))
    await user.type(screen.getByLabelText('Correo del paciente'), 'no-es-correo')
    await user.click(screen.getByRole('button', { name: 'Enviar por correo' }))
    expect(screen.getByText('Revisa el correo del paciente.')).toBeInTheDocument()
    expect(sent).toHaveLength(0)

    await user.clear(screen.getByLabelText('Correo del paciente'))
    await user.type(screen.getByLabelText('Correo del paciente'), 'paciente@ejemplo.cl')
    await user.click(screen.getByRole('button', { name: 'Enviar por correo' }))
    await waitFor(() => expect(sent).toHaveLength(1))
    expect(sent[0]).toMatchObject({
      to: 'paciente@ejemplo.cl',
      subject: expect.stringMatching(/^Informe de Nasofibroscopía del/),
    })
    expect(sent[0].attachment.name).toMatch(/\.pdf$/)
    expect(await screen.findByText(/^Enviado a paciente@ejemplo\.cl/)).toBeInTheDocument()
    const [c] = await store.listConsultations(p.id)
    expect(c).toMatchObject({ status: 'enviada', sentTo: 'paciente@ejemplo.cl' })
  })
})

describe('Plantillas', () => {
  it('se editan en Ajustes y se eligen en el informe sin pisar lo ya escrito', async () => {
    const store = new MemoryStorage()
    const user = userEvent.setup()
    const p = makePatient({ name: 'Paciente De Prueba' })
    await store.savePatient(p)
    render(<App store={store} />)

    await user.click(await screen.findByRole('button', { name: 'Ajustes' }))
    await user.click(screen.getByRole('button', { name: 'Agregar plantilla' }))
    const name = screen.getByLabelText('Nombre del examen')
    await user.clear(name)
    await user.type(name, 'Laringoscopía')
    await user.type(screen.getByRole('textbox', { name: 'Texto de la plantilla' }), 'Cuerdas vocales:')
    await user.click(screen.getByRole('button', { name: 'Guardar plantillas' }))
    expect(await screen.findByText('Guardado')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Pacientes' }))
    await user.click(await screen.findByRole('button', { name: 'Pacientes' }))
    await user.click(await screen.findByRole('button', { name: 'Pacientes' }))
    await user.click(await screen.findByText('Paciente De Prueba'))
    await user.click(await screen.findByRole('button', { name: 'Nueva consulta' }))
    await user.click(await screen.findByRole('button', { name: 'Siguiente: Informe ›' }))
    const examen = screen.getByLabelText('Examen')
    const texto = () => screen.getByRole('textbox', { name: 'Texto del informe' })
    expect(texto()).toHaveTextContent('Hallazgos')

    // Texto sin tocar: se cambia por el de la plantilla.
    await user.selectOptions(examen, 'Laringoscopía')
    await waitFor(() => expect(texto()).toHaveTextContent(/^Cuerdas vocales:$/))
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Laringoscopía')

    // Texto ya escrito: se mantiene y se ofrece reemplazarlo.
    await user.type(texto(), ' normales.')
    await user.selectOptions(examen, 'Nasofibroscopía')
    expect(await screen.findByText(/Se mantuvo el texto ya escrito/)).toBeInTheDocument()
    // (jsdom deja el cursor al inicio: el orden de las palabras no importa aquí)
    expect(texto()).toHaveTextContent(/normales\./)
    expect(texto()).toHaveTextContent(/Cuerdas vocales:/)
    const [c] = await store.listConsultations(p.id)
    await waitFor(async () => expect((await store.getConsultation(c.id))?.kind).toBe('Nasofibroscopía'))
    await user.click(screen.getByRole('button', { name: 'Usar el texto de la plantilla' }))
    await waitFor(() => expect(texto()).toHaveTextContent('Fosas nasales:'))
  })
})
