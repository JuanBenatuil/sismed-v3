import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it } from 'vitest'
import { MemoryStorage } from '../../adapters/memory/MemoryStorage'
import { reportPhotos } from '../../domain/consultation'
import { makePatient } from '../../test/storageContract'
import { seedProfile } from '../../test/profiles'
import { MemoryCloud } from '../../adapters/memory/MemoryCloud'
import { MemorySyncState } from '../../adapters/memory/MemorySyncState'
import { SyncingStorage } from '../../application/backup'
import { addAttachment } from '../../application/consultations'
import type { OutgoingMail } from '../../ports/MailPort'
import { fakeAuth } from '../../test/fakeAuth'
import { App } from '../App'
import { BackupController } from '../backup'
import { loadProfiles, saveProfiles } from '../profiles'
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
  await empezarDesdeFicha(user)
  return { user, p }
}

/** En la ficha, "Nueva consulta" pasa por Datos del paciente (#85) y llega a Fotos. */
async function empezarDesdeFicha(user: ReturnType<typeof userEvent.setup>) {
  await user.click(await screen.findByRole('button', { name: 'Nueva consulta' }))
  await screen.findByText('RUN válido. Ya está registrado.')
  await user.click(screen.getByRole('button', { name: 'Siguiente: Fotos ›' }))
  await screen.findByRole('button', { name: 'Siguiente: Elegir fotos ›' })
}

type User = ReturnType<typeof userEvent.setup>

/** Fotos › Elegir fotos › Informe. */
async function irAlInforme(user: User) {
  await user.click(await screen.findByRole('button', { name: 'Siguiente: Elegir fotos ›' }))
  await user.click(screen.getByRole('button', { name: 'Siguiente: Informe ›' }))
}

/** Hasta el envío: el motivo es obligatorio (#81). */
async function irAlEnvio(user: User) {
  await irAlInforme(user)
  await user.type(screen.getByLabelText(/Motivo|Comentario/), 'Control')
  await user.click(screen.getByRole('button', { name: 'Siguiente: Envío ›' }))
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
    expect(await screen.findByText('3 tomadas')).toBeInTheDocument()
    // La más reciente queda primera en la lista (#67) y se destaca (#76). Aquí solo se miran.
    const fotos = screen.getAllByRole('img', { name: /^Foto \d/ }).map((b) => b.getAttribute('aria-label'))
    expect(fotos).toEqual(['Foto 3', 'Foto 2', 'Foto 1'])
    expect(screen.getByRole('img', { name: 'Foto 3' })).toHaveTextContent('Recién tomada')
    expect(screen.getAllByText('Recién tomada')).toHaveLength(1)
    expect(screen.queryByRole('button', { name: 'Foto 1' })).not.toBeInTheDocument()

    // Elegir fotos es un paso aparte (#81).
    await user.click(screen.getByRole('button', { name: 'Siguiente: Elegir fotos ›' }))
    // Llegan sin elegir.
    expect(await screen.findByText(/^0 de 3 elegidas/)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Foto 1' }))
    expect(await screen.findByText(/^1 de 3 elegidas/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Foto 1' })).toHaveAttribute('aria-pressed', 'true')

    await user.click(screen.getByRole('button', { name: 'Quitar todas' }))
    expect(await screen.findByText(/^0 de 3 elegidas/)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Seleccionar todas' }))
    expect(await screen.findByText(/^3 de 3 elegidas/)).toBeInTheDocument()
    // Los pasos también se pueden cliquear para ir y volver.
    const pasos = screen.getByRole('list', { name: 'Pasos de la consulta' })
    await user.click(within(pasos).getByRole('button', { name: 'Informe' }))
    expect(await screen.findByLabelText('Texto del informe')).toBeInTheDocument()
    expect(within(pasos).getByRole('button', { name: 'Informe' })).toHaveAttribute('aria-current', 'step')
    await user.click(screen.getByRole('button', { name: 'Cambiar fotos' }))
    expect(await screen.findByText(/^3 de 3 elegidas/)).toBeInTheDocument()
    // La cámara es de una sola vez: ya no es un paso, se vuelve con la pregunta.
    expect(within(pasos).queryByRole('button', { name: 'Fotos' })).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: '¿Tomar más fotos?' }))
    expect(await screen.findByText('3 tomadas')).toBeInTheDocument()
  })

  it('la cabecera dice primero de quién es la consulta (#116)', async () => {
    const store = new MemoryStorage()
    await abrirConsulta(store)
    expect(await screen.findByRole('heading', { level: 1, name: 'Paciente De Prueba' })).toBeInTheDocument()
    const cabecera = screen.getByRole('banner')
    expect(cabecera).toHaveTextContent(/RUN [\d.]+-[\dK] · Nasofibroscopía · /)
    expect(within(cabecera).getByRole('list', { name: 'Pasos de la consulta' })).toBeInTheDocument()
    expect(within(cabecera).getByText('Guardado en este equipo')).toBeInTheDocument()
  })

  it('amplía una foto antes de elegirla, con el teclado también (#116)', async () => {
    const store = new MemoryStorage()
    const { user } = await abrirConsulta(store)
    await user.upload(screen.getByLabelText('Agregar desde archivo'), [img('a'), img('b')])
    await screen.findByText('2 tomadas')
    await user.click(screen.getByRole('button', { name: 'Siguiente: Elegir fotos ›' }))
    await user.click(await screen.findByRole('button', { name: 'Ampliar foto 1' }))
    // Ampliar no la elige ni la quita.
    expect(screen.getByText(/^0 de 2 elegidas/)).toBeInTheDocument()
    const visor = screen.getByRole('dialog', { name: 'Foto 1 de 2' })
    expect(within(visor).getByRole('button', { name: 'Foto anterior' })).toBeDisabled()
    await user.keyboard('{ArrowRight}')
    expect(screen.getByRole('dialog', { name: 'Foto 2 de 2' })).toBeInTheDocument()
    await user.keyboard('{ArrowRight}')
    expect(screen.getByRole('dialog', { name: 'Foto 2 de 2' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Elegir para el informe' }))
    expect(await screen.findByRole('button', { name: 'Quitar del informe' })).toBeInTheDocument()
    expect(screen.getByText(/^1 de 2 elegidas/)).toBeInTheDocument()
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    await waitFor(() => expect(screen.getByRole('button', { name: 'Ampliar foto 2' })).toHaveFocus())
  })

  it('desde el orden en el informe se ve la foto en grande y se le escribe el rótulo', async () => {
    const store = new MemoryStorage()
    const { user } = await abrirConsulta(store)
    await user.upload(screen.getByLabelText('Agregar desde archivo'), [img('a'), img('b')])
    await screen.findByText('2 tomadas')
    await user.click(screen.getByRole('button', { name: 'Siguiente: Elegir fotos ›' }))
    await user.click(await screen.findByRole('button', { name: 'Seleccionar todas' }))
    await user.click(await screen.findByRole('button', { name: 'Ver en grande la foto 1 del informe' }))
    const visor = screen.getByRole('dialog', { name: 'Foto 1 de 2' })
    await user.type(within(visor).getByRole('textbox'), 'Cuerda vocal{ArrowLeft}')
    // Las flechas dentro del rótulo no cambian de foto; pasar con el botón lo guarda.
    expect(screen.getByRole('dialog', { name: 'Foto 1 de 2' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Foto siguiente' }))
    await user.type(within(screen.getByRole('dialog')).getByRole('textbox'), 'Epiglotis')
    // Escape cierra sin pasar por `blur`: igual se guarda.
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(await screen.findByDisplayValue('Cuerda vocal')).toBeInTheDocument()
    expect(await screen.findByDisplayValue('Epiglotis')).toBeInTheDocument()
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Ver en grande la foto 2 del informe' })).toHaveFocus(),
    )
  })

  it('al rotular, Enter pasa a la foto siguiente sin soltar el teclado', async () => {
    const store = new MemoryStorage()
    const { user } = await abrirConsulta(store)
    await user.upload(screen.getByLabelText('Agregar desde archivo'), [img('a'), img('b')])
    await screen.findByText('2 tomadas')
    await user.click(screen.getByRole('button', { name: 'Siguiente: Elegir fotos ›' }))
    await user.click(await screen.findByRole('button', { name: 'Seleccionar todas' }))
    await user.click(await screen.findByRole('button', { name: 'Ver en grande la foto 1 del informe' }))
    // El cursor ya está en el rótulo.
    await user.keyboard('Uno{Enter}Dos')
    expect(screen.getByRole('dialog', { name: 'Foto 2 de 2' })).toBeInTheDocument()
    await user.keyboard('{Shift>}{Enter}{/Shift}')
    expect(within(screen.getByRole('dialog')).getByRole('textbox')).toHaveValue('Uno')
    await user.keyboard('{Enter}')
    expect(within(screen.getByRole('dialog')).getByRole('textbox')).toHaveValue('Dos')
    // En la última, Enter guarda y cierra.
    await user.keyboard('{Enter}')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(await screen.findByDisplayValue('Uno')).toBeInTheDocument()
    expect(await screen.findByDisplayValue('Dos')).toBeInTheDocument()
  })

  it('sin fotos se puede seguir directo al informe', async () => {
    const store = new MemoryStorage()
    const { user } = await abrirConsulta(store)
    await user.click(screen.getByRole('button', { name: 'Seguir sin fotos' }))
    expect(await screen.findByLabelText('Texto del informe')).toBeInTheDocument()
  })

  it('no deja pasar al envío sin motivo (#81)', async () => {
    const store = new MemoryStorage()
    const { user } = await abrirConsulta(store)
    await irAlInforme(user)
    await user.click(screen.getByRole('button', { name: 'Siguiente: Envío ›' }))
    expect(screen.getByLabelText('Texto del informe')).toBeInTheDocument()
    expect(screen.getByText(/para continuar\.$/)).toBeInTheDocument()
    const motivo = screen.getByLabelText(/Motivo|Comentario/)
    expect(motivo).toHaveAttribute('aria-invalid', 'true')
    await waitFor(() => expect(motivo).toHaveFocus())
    // Tampoco por la lista de pasos.
    const pasos = screen.getByRole('list', { name: 'Pasos de la consulta' })
    await user.click(within(pasos).getByRole('button', { name: 'Envío' }))
    expect(screen.queryByTitle('Vista previa del PDF')).not.toBeInTheDocument()
    await user.type(motivo, 'Disfonía')
    expect(screen.queryByText(/para continuar\.$/)).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Siguiente: Envío ›' }))
    expect(await screen.findByTitle('Vista previa del PDF')).toBeInTheDocument()
  })

  it('escribe el informe con autoguardado, ordena y rotula las fotos', async () => {
    const store = new MemoryStorage()
    const { user, p } = await abrirConsulta(store)
    await user.upload(screen.getByLabelText('Agregar desde archivo'), [img('a'), img('b')])
    await screen.findByText('2 tomadas')
    await irAlInforme(user)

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

    // Orden y rótulos están en Elegir fotos.
    await user.click(screen.getByRole('button', { name: 'Cambiar fotos' }))
    await user.click(await screen.findByRole('button', { name: 'Seleccionar todas' }))
    await screen.findByText(/^2 de 2 elegidas/)
    const [a, b] = reportPhotos(await store.listPhotos(c.id))
    await user.click(await screen.findByRole('button', { name: 'Bajar foto 1' }))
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
    await irAlInforme(user)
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
    await irAlEnvio(user)
    expect(await screen.findByTitle('Vista previa del PDF')).toBeInTheDocument()
    const link = screen.getByRole('link', { name: 'Descargar PDF' })
    expect(link.getAttribute('download')).toMatch(/^Informe .*Paciente De Prueba .*\.pdf$/)
    expect(screen.getByText('El PDF va sin membrete. Complétalo en Ajustes.')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: '‹ Atrás: Informe' }))
    expect(screen.getByLabelText('Texto del informe')).toBeInTheDocument()
  })

  it('terminar la consulta borra las fotos no elegidas y la deja solo para leer (#82)', async () => {
    const store = new MemoryStorage()
    const { user, p } = await abrirConsulta(store)
    await user.upload(screen.getByLabelText('Agregar desde archivo'), [img('a'), img('b'), img('c')])
    await screen.findByText('3 tomadas')
    await user.click(screen.getByRole('button', { name: 'Siguiente: Elegir fotos ›' }))
    await user.click(await screen.findByRole('button', { name: 'Foto 2' }))
    await user.click(screen.getByRole('button', { name: 'Foto 3' }))
    await screen.findByText(/^2 de 3 elegidas/)
    await user.click(screen.getByRole('button', { name: 'Siguiente: Informe ›' }))
    await user.type(screen.getByLabelText(/Motivo|Comentario/), 'Control')
    await user.click(screen.getByRole('button', { name: 'Siguiente: Envío ›' }))
    // (las imágenes de prueba no son fotos reales: aquí no importa el PDF)
    await user.click(await screen.findByRole('button', { name: 'Terminar consulta' }))
    expect(screen.getByRole('alertdialog')).toHaveTextContent('El informe todavía no se ha enviado')
    await user.click(screen.getByRole('button', { name: 'Todavía no' }))
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Terminar consulta' }))
    await user.click(screen.getByRole('button', { name: 'Terminar de todos modos' }))
    expect(screen.getByRole('alertdialog')).toHaveTextContent('solo para leer y no se podrá editar')
    expect(screen.getByRole('alertdialog')).toHaveTextContent('Se borra la foto no elegida')
    await user.click(screen.getByRole('button', { name: 'Sí, terminar' }))

    expect(await screen.findByText('Terminada sin enviar · solo lectura')).toBeInTheDocument()
    expect(screen.getByText('Fotos del informe (2)')).toBeInTheDocument()
    expect(screen.queryByLabelText('Texto del informe')).not.toBeInTheDocument()
    expect(screen.queryByRole('list', { name: 'Pasos de la consulta' })).not.toBeInTheDocument()
    const [c] = await store.listConsultations(p.id)
    expect(c).toMatchObject({ status: 'terminada', reason: 'Control', finishedAt: expect.any(String) })
    expect(await store.listPhotos(c.id)).toHaveLength(2)
  })

  it('al volver a la ficha la consulta dice dónde quedó y se puede retomar', async () => {
    const store = new MemoryStorage()
    const { user } = await abrirConsulta(store)
    await user.click(screen.getByRole('button', { name: 'Volver' }))
    await user.click(await screen.findByText('Quedó en Fotos'))
    expect(await screen.findByRole('list', { name: 'Pasos de la consulta' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Volver' }))
    await screen.findByText('Quedó en Fotos')
    expect(within(screen.getByRole('main')).getAllByText('Quedó en Fotos')).toHaveLength(1)
  })

  it('el menú ya no tiene "Consulta": las sin terminar se siguen desde Inicio (#85)', async () => {
    const store = new MemoryStorage()
    const { user } = await abrirConsulta(store)
    expect(screen.queryByRole('button', { name: 'Consulta' })).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Inicio' }))
    const lista = await screen.findByRole('list', { name: 'Consultas sin terminar' })
    expect(within(lista).getByText('Paciente De Prueba')).toBeInTheDocument()
    await user.click(within(lista).getByRole('button', { name: 'Seguir la consulta de Paciente De Prueba' }))
    expect(await screen.findByRole('list', { name: 'Pasos de la consulta' })).toBeInTheDocument()
  })

  it('descartar pide confirmación y manda la consulta a la papelera; de ahí se recupera (#85, #127)', async () => {
    const store = new MemoryStorage()
    const { user, p } = await abrirConsulta(store)
    await user.upload(screen.getByLabelText('Agregar desde archivo'), [img('a')])
    await screen.findByText('1 tomada')
    await user.click(screen.getByRole('button', { name: 'Descartar consulta' }))
    const dialog = screen.getByRole('alertdialog', { name: '¿Descartar esta consulta?' })
    expect(await within(dialog).findByText('su foto')).toBeInTheDocument()
    await user.click(within(dialog).getByRole('button', { name: 'Volver' }))
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
    expect(await store.listConsultations(p.id)).toHaveLength(1)

    await user.click(screen.getByRole('button', { name: 'Descartar consulta' }))
    await user.click(
      within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Descartar consulta' }),
    )
    expect(await screen.findByRole('heading', { level: 1, name: 'Paciente De Prueba' })).toBeInTheDocument()
    expect(await screen.findByText(/Todavía no tiene consultas/)).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Inicio' }))
    expect(await screen.findByText('No hay consultas sin terminar.')).toBeInTheDocument()
    await user.click(await screen.findByRole('button', { name: 'Papelera (1)' }))
    expect(await screen.findByText(/1 foto · Se borra en 30 días/)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Recuperar la consulta de Paciente De Prueba' }))
    expect(await screen.findByText('La papelera está vacía.')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Volver' }))
    expect(
      await screen.findByRole('button', { name: 'Seguir la consulta de Paciente De Prueba' }),
    ).toBeInTheDocument()
  })
})

describe('consulta descartada en otro PC (#95)', () => {
  it('avisa en vez de dejar escribiendo en una consulta que ya no existe', async () => {
    const store = new MemoryStorage()
    const { p } = await abrirConsulta(store)
    const [c] = await store.listConsultations(p.id)
    await store.deleteConsultation(c.id)
    act(() => notifyDataChanged())
    expect(await screen.findByText('Esta consulta ya no existe')).toBeInTheDocument()
    expect(await store.getConsultation(c.id)).toBeUndefined()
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
    await empezarDesdeFicha(user)
    await irAlEnvio(user)
    await screen.findByTitle('Vista previa del PDF')

    // Un video del celular ya adjunto (#83): va como enlace al final del mensaje.
    const [enCurso] = await store.listConsultations(p.id)
    await addAttachment(store, enCurso.id, {
      fileId: 'f1',
      name: 'Video del celular 10.42',
      size: 38 * 1024 * 1024,
      link: 'https://drive.ficticio/f1',
      source: 'celular',
      addedAt: new Date().toISOString(),
    })
    notifyDataChanged()
    expect(await screen.findByRole('link', { name: 'Video del celular 10.42' })).toBeInTheDocument()
    expect(screen.getByLabelText('Correo del paciente')).toHaveValue('paciente@ejemplo.cl')
    // Un solo botón de color: hasta enviar, es "Enviar por correo" (#116). El video va antes del mensaje.
    expect(screen.getByRole('button', { name: 'Enviar por correo' })).not.toHaveClass('btn--secondary')
    expect(screen.getByRole('button', { name: 'Terminar consulta' })).toHaveClass('btn--secondary')
    expect(
      screen
        .getByRole('button', { name: 'Subir video desde el celular' })
        .compareDocumentPosition(screen.getByLabelText('Mensaje')) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy()
    expect((screen.getByLabelText('Mensaje') as HTMLTextAreaElement).value).toContain('Hola Paciente:')
    // El asunto se ve y se puede cambiar para este envío, pero no dejar vacío (#120).
    const asunto = screen.getByLabelText('Asunto')
    expect((asunto as HTMLInputElement).value).toMatch(/^Informe de Nasofibroscopía del/)
    await user.clear(asunto)
    await user.click(screen.getByRole('button', { name: 'Enviar por correo' }))
    expect(screen.getByText('Escribe el asunto.')).toBeInTheDocument()
    expect(asunto).toHaveFocus()
    await user.type(asunto, 'Informe de Nasofibroscopía del control')
    await user.clear(screen.getByLabelText('Correo del paciente'))
    await user.type(screen.getByLabelText('Correo del paciente'), 'no-es-correo')
    await user.click(screen.getByRole('button', { name: 'Enviar por correo' }))
    expect(screen.getByText('Revisa el correo del paciente.')).toBeInTheDocument()
    expect(screen.getByLabelText('Correo del paciente')).toHaveFocus()
    expect(sent).toHaveLength(0)

    await user.clear(screen.getByLabelText('Correo del paciente'))
    await user.type(screen.getByLabelText('Correo del paciente'), 'paciente@ejemplo.cl')
    await user.click(screen.getByRole('button', { name: 'Enviar por correo' }))
    await user.click(screen.getByRole('button', { name: 'Enviar así' }))
    await waitFor(() => expect(sent).toHaveLength(1))
    expect(sent[0]).toMatchObject({
      to: 'paciente@ejemplo.cl',
      subject: expect.stringMatching(/^Informe de Nasofibroscopía del/),
    })
    expect(sent[0].attachment.name).toMatch(/\.pdf$/)
    expect(sent[0].text).toContain('\n\nAdjuntos:\n- Video del celular 10.42: https://drive.ficticio/f1')
    expect(await screen.findByText(/^Enviado a paciente@ejemplo\.cl/)).toBeInTheDocument()
    const [c] = await store.listConsultations(p.id)
    expect(c).toMatchObject({ status: 'enviada', sentTo: 'paciente@ejemplo.cl' })
    expect(screen.getByRole('button', { name: 'Enviar de nuevo' })).toHaveClass('btn--secondary')
    expect(screen.getByRole('button', { name: 'Terminar consulta' })).not.toHaveClass('btn--secondary')
    // El visto se anima al enviarse, no cada vez que se vuelve a este paso (#116).
    const confirmacion = () => screen.getByText(/^Enviado a paciente@ejemplo\.cl/).closest('[role=status]')
    expect(confirmacion()).toHaveClass('just-sent')
    await user.click(screen.getByRole('button', { name: '‹ Atrás: Informe' }))
    await user.click(screen.getByRole('button', { name: 'Siguiente: Envío ›' }))
    await screen.findByText(/^Enviado a paciente@ejemplo\.cl/)
    expect(confirmacion()).not.toHaveClass('just-sent')
    // Ya se envió: al terminar no dice lo contrario (#112).
    await user.click(screen.getByRole('button', { name: 'Terminar consulta' }))
    expect(await screen.findByRole('alertdialog')).toHaveTextContent('¿Terminar la consulta?')
  })

  it('el saludo sale solo al enviar y un enlace del mensaje va como enlace (#131)', async () => {
    const [perfil] = loadProfiles()
    saveProfiles([
      {
        ...perfil,
        mail: {
          subject: 'Informe',
          message: '{saludo} {nombre}:\nOpine en https://ejemplo.cl/resena gracias.',
          signature: false,
        },
      },
    ])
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
    await local.savePatient(makePatient({ name: 'María De Prueba', email: 'maria@ejemplo.cl' }))
    render(<App store={store} backup={backup} />)
    await user.click(await screen.findByRole('button', { name: 'Pacientes' }))
    await user.click(await screen.findByText('María De Prueba'))
    await empezarDesdeFicha(user)
    await irAlEnvio(user)
    await screen.findByTitle('Vista previa del PDF')
    expect((screen.getByLabelText('Mensaje') as HTMLTextAreaElement).value).toBe(
      'Estimada María:\nOpine en https://ejemplo.cl/resena gracias.',
    )
    expect(screen.queryByRole('button', { name: 'Estimada' })).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Enviar por correo' }))
    await user.click(screen.getByRole('button', { name: 'Enviar así' }))
    await user.click(screen.getByRole('button', { name: 'Enviar sin adjuntos' }))
    await waitFor(() => expect(sent).toHaveLength(1))
    expect(sent[0].html).toContain('<a href="https://ejemplo.cl/resena">https://ejemplo.cl/resena</a>')
  })

  it('si el correo falla y se termina, se puede corregir y enviar desde la terminada (#112)', async () => {
    const [perfil] = loadProfiles()
    saveProfiles([{ ...perfil, letterhead: { ...perfil.letterhead, name: 'Dra. Ficticia' } }])
    const sync = new MemorySyncState()
    const local = new MemoryStorage()
    const store = new SyncingStorage(local, sync)
    const auth = fakeAuth()
    await auth.connect()
    const sent: OutgoingMail[] = []
    const send = async (m: OutgoingMail) => {
      if (m.to === 'malo@ejemplo.cl') throw new Error('Gmail respondió 400')
      sent.push(m)
    }
    const backup = new BackupController({
      store,
      local,
      sync,
      cloud: new MemoryCloud(),
      mail: { send },
      auth,
      profiles: { list: () => [], merge: () => {} },
    })
    const user = userEvent.setup()
    await local.savePatient(makePatient({ name: 'Paciente De Prueba', email: 'malo@ejemplo.cl' }))
    render(<App store={store} backup={backup} />)
    await user.click(await screen.findByRole('button', { name: 'Pacientes' }))
    await user.click(await screen.findByText('Paciente De Prueba'))
    await empezarDesdeFicha(user)
    await irAlEnvio(user)
    await screen.findByTitle('Vista previa del PDF')
    await user.click(screen.getByRole('button', { name: 'Enviar por correo' }))
    await user.click(screen.getByRole('button', { name: 'Enviar así' }))
    await user.click(screen.getByRole('button', { name: 'Enviar sin adjuntos' }))
    expect(await screen.findByText(/^No se pudo enviar \(Gmail respondió 400\)/)).toBeInTheDocument()
    // No salió: enviar sigue siendo lo principal.
    expect(screen.getByRole('button', { name: 'Terminar consulta' })).toHaveClass('btn--secondary')

    await user.click(screen.getByRole('button', { name: 'Terminar consulta' }))
    expect(await screen.findByRole('alertdialog')).toHaveTextContent('está en la bandeja de salida')
    await user.click(screen.getByRole('button', { name: 'Sí, terminar' }))
    expect(await screen.findByText('Terminada sin enviar · solo lectura')).toBeInTheDocument()
    await screen.findByTitle('Vista previa del PDF')
    const correo = screen.getByLabelText('Correo del paciente')
    await user.clear(correo)
    await user.type(correo, 'bueno@ejemplo.cl')
    // El mensaje también se puede escribir desde la terminada (#123).
    const mensaje = screen.getByLabelText('Mensaje')
    expect((mensaje as HTMLTextAreaElement).value).toContain('Hola Paciente:')
    await user.clear(mensaje)
    await user.type(mensaje, 'Se lo envío de nuevo.')
    await user.click(screen.getByRole('button', { name: 'Enviar por correo' }))
    await waitFor(() => expect(sent.map((m) => m.to)).toEqual(['bueno@ejemplo.cl']))
    expect(sent[0].text).toMatch(/^Se lo envío de nuevo\.\n\nDra\. Ficticia/)
    expect(sent[0].html).toContain('Se lo envío de nuevo.')
    expect(await screen.findByText('Terminada · solo lectura')).toBeInTheDocument()
    expect(screen.getAllByText(/bueno@ejemplo\.cl/)).toHaveLength(1)
    expect(screen.getByText(/^Hoy \d\d:\d\d$/)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Nueva consulta' }))
    expect(await screen.findByRole('heading', { name: 'Datos del paciente' })).toBeInTheDocument()
  })

  it('avisa si la foto no se pudo guardar (#112)', async () => {
    const store = new MemoryStorage()
    const { user } = await abrirConsulta(store)
    store.addPhoto = async () => {
      throw new DOMException('lleno', 'QuotaExceededError')
    }
    await user.upload(screen.getByLabelText('Agregar desde archivo'), img('a'))
    expect(await screen.findByText(/^La foto no se guardó\. No queda espacio/)).toBeInTheDocument()
  })

  it('sin fotos ni adjuntos avisa antes de enviar por si falta un video', async () => {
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
    await local.savePatient(makePatient({ name: 'Paciente De Prueba', email: 'paciente@ejemplo.cl' }))
    render(<App store={store} backup={backup} />)
    await user.click(await screen.findByRole('button', { name: 'Pacientes' }))
    await user.click(await screen.findByRole('button', { name: 'Pacientes' }))
    await user.click(await screen.findByText('Paciente De Prueba'))
    await empezarDesdeFicha(user)
    await irAlEnvio(user)
    await screen.findByTitle('Vista previa del PDF')

    await user.click(screen.getByRole('button', { name: 'Enviar por correo' }))
    // La plantilla quedó sin escribir: se avisa antes (#116).
    expect(screen.getByRole('alertdialog')).toHaveTextContent(
      'Quedó sin escribir: Fosas nasales, Rinofaringe',
    )
    await user.click(screen.getByRole('button', { name: 'Enviar así' }))
    expect(screen.getByRole('alertdialog')).toHaveTextContent('¿Necesitas adjuntar un video')
    expect(sent).toHaveLength(0)
    await user.click(screen.getByRole('button', { name: 'Adjuntar video' }))
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Enviar por correo' }))
    await user.click(screen.getByRole('button', { name: 'Enviar así' }))
    await user.click(screen.getByRole('button', { name: 'Enviar sin adjuntos' }))
    await waitFor(() => expect(sent).toHaveLength(1))
  })
})

describe('Plantillas', () => {
  it('se editan en su sección y se eligen en el informe sin pisar lo ya escrito', async () => {
    const store = new MemoryStorage()
    const user = userEvent.setup()
    const p = makePatient({ name: 'Paciente De Prueba' })
    await store.savePatient(p)
    render(<App store={store} />)

    await user.click(await screen.findByRole('button', { name: 'Plantillas' }))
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
    await empezarDesdeFicha(user)
    await irAlInforme(user)
    const examen = screen.getByLabelText('Examen')
    const texto = () => screen.getByRole('textbox', { name: 'Texto del informe' })
    expect(texto()).toHaveTextContent('Hallazgos')

    // Texto sin tocar: se cambia por el de la plantilla.
    await user.selectOptions(examen, 'Laringoscopía')
    await waitFor(() => expect(texto()).toHaveTextContent(/^Cuerdas vocales:$/))
    expect(screen.getByRole('banner')).toHaveTextContent(/Laringoscopía/)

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
