import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it } from 'vitest'
import { MemoryStorage } from '../../adapters/memory/MemoryStorage'
import { seedProfile } from '../../test/profiles'
import { App } from '../App'
import { loadProfiles, saveProfiles } from '../profiles'

const formato = { subject: 'Informe de {nombre}', message: 'Hola {nombre}, del {fecha}' }

async function abrirEditor(user: ReturnType<typeof userEvent.setup>) {
  render(<App store={new MemoryStorage()} />)
  await user.click(await screen.findByRole('button', { name: 'Ajustes' }))
  await user.click(screen.getByRole('button', { name: 'Editar correo' }))
  return within(screen.getByRole('region', { name: 'Vista previa del correo' }))
}

beforeEach(() => {
  localStorage.clear()
  seedProfile()
})

describe('Formato del correo (#120)', () => {
  it('muestra los datos como fichas y la vista previa con un paciente inventado', async () => {
    const preview = await abrirEditor(userEvent.setup())
    const asunto = screen.getByRole('textbox', { name: 'Asunto' })
    expect(asunto).toHaveTextContent('Informe de Examen del Fecha')
    expect(asunto.querySelectorAll('[data-field]')).toHaveLength(2)
    expect(preview.getByText(/^Informe de Nasofibroscopía del \d/)).toBeInTheDocument()
    expect(preview.getByText(/^Hola Marcela:/)).toBeInTheDocument()
    // Sin tocar nada no hay original al que volver ni cambios que descartar.
    expect(screen.queryByRole('button', { name: 'Volver al original' })).not.toBeInTheDocument()
    expect(screen.queryByText('Cambios sin guardar')).not.toBeInTheDocument()
  })

  it('agrega un dato donde está el cursor y lo guarda en el perfil', async () => {
    const user = userEvent.setup()
    await abrirEditor(user)
    const dato = screen.getByRole('button', { name: 'Nombre completo' })
    expect(dato).toBeDisabled()
    screen.getByRole('textbox', { name: 'Asunto' }).focus()
    await waitFor(() => expect(dato).toBeEnabled())
    await user.click(dato)
    expect(screen.getByText('Cambios sin guardar')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Guardar correo' }))
    expect(screen.getByText('Guardado')).toBeInTheDocument()
    expect(loadProfiles()[0].mail?.subject).toContain('{nombre_completo}')
    expect(loadProfiles()[0].mail?.message).toContain('Hola {nombre}:')
  })

  it('vuelve al formato de la app y deja de guardar uno propio', async () => {
    saveProfiles([{ ...loadProfiles()[0], mail: formato }])
    const user = userEvent.setup()
    const preview = await abrirEditor(user)
    expect(preview.getByText('Informe de Marcela')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Volver al original' }))
    await user.click(screen.getByRole('button', { name: 'Guardar correo' }))
    expect(loadProfiles()[0].mail).toBeUndefined()
    expect(screen.getByRole('textbox', { name: 'Mensaje' })).toHaveTextContent('Le adjunto el informe')
  })

  it('avisa si faltan el nombre, la fecha o datos del perfil', async () => {
    saveProfiles([{ ...loadProfiles()[0], mail: { subject: 'Informe', message: 'Fono: {telefono}' } }])
    await abrirEditor(userEvent.setup())
    expect(screen.getByText('El correo no lleva el nombre del paciente.')).toBeInTheDocument()
    expect(screen.getByText('El correo no lleva la fecha de la consulta.')).toBeInTheDocument()
    expect(screen.getByText(/^Falta completar en tu perfil: teléfono/)).toBeInTheDocument()
  })

  it('no guarda un asunto vacío y pregunta antes de salir con cambios', async () => {
    const id = loadProfiles()[0].id
    localStorage.setItem(`sismed.mailDraft.${id}`, JSON.stringify({ ...formato, subject: ' ' }))
    const user = userEvent.setup()
    render(<App store={new MemoryStorage()} />)
    // Con un borrador pendiente, Ajustes abre directo en el editor.
    await user.click(await screen.findByRole('button', { name: 'Ajustes' }))
    await user.click(screen.getByRole('button', { name: 'Guardar correo' }))
    expect(screen.getByText('Escribe el asunto.')).toBeInTheDocument()
    expect(loadProfiles()[0].mail).toBeUndefined()
    await user.click(screen.getByRole('button', { name: 'Volver' }))
    const ventana = within(screen.getByRole('alertdialog'))
    await user.click(ventana.getByRole('button', { name: 'Descartar cambios' }))
    expect(localStorage.getItem(`sismed.mailDraft.${id}`)).toBeNull()
    expect(screen.getByRole('button', { name: 'Editar correo' })).toBeInTheDocument()
  })
})
