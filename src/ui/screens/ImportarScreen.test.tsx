import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { MemoryStorage } from '../../adapters/memory/MemoryStorage'
import { fakeRuns } from '../../test/fakeRun'
import { seedProfile } from '../../test/profiles'
import { App } from '../App'

// En jsdom no corre pdf.js: el "PDF" ficticio es su propio texto.
vi.mock('../../adapters/pdf/pdfText', () => ({
  pdfTextInBrowser: async (data: ArrayBuffer) => new TextDecoder().decode(data),
}))

const [runAna, runPedro] = fakeRuns(2, 21)
const pdf = (name: string, text: string) => new File([text], name, { type: 'application/pdf' })

beforeEach(() => {
  seedProfile()
})

describe('Importar historial', () => {
  it('lee la carpeta, muestra la revisión, permite asignar lo dudoso e importa', async () => {
    const user = userEvent.setup()
    const store = new MemoryStorage()
    render(<App store={store} />)
    await user.click(await screen.findByRole('button', { name: 'Ajustes' }))
    await user.click(await screen.findByRole('button', { name: 'Importar historial' }))

    await user.upload(screen.getByLabelText('Elegir carpeta'), [
      pdf('ana.pdf', `Paciente: Ana Ficticia\nRUN: ${runAna}\nFecha: 03/05/2021\nTexto del informe.`),
      pdf('escaneado.pdf', ''),
    ])

    const pacientes = (await screen.findByRole('heading', { name: 'Pacientes' })).closest('section')!
    expect(within(pacientes).getByDisplayValue('Ana Ficticia')).toBeInTheDocument()
    expect(screen.getByText('Sin texto (¿escaneado?)')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Importar 1 informe' })).toBeEnabled()

    // Lo dudoso se asigna a mano: RUN nuevo → pide el nombre.
    await user.type(screen.getByPlaceholderText('RUN del paciente'), runPedro)
    await user.type(screen.getByPlaceholderText('Nombre'), 'Pedro Inventado')
    expect(within(pacientes).getByDisplayValue('Pedro Inventado')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Importar 2 informes' }))
    expect(await screen.findByText(/Se importaron 2 informes y 2 pacientes nuevos/)).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Ver pacientes' }))
    await user.click(await screen.findByText('Ana Ficticia'))
    expect(await screen.findByText('Importada')).toBeInTheDocument()
    await user.click(screen.getByText('Informe anterior'))
    expect(await screen.findByText('Informe importado: ana.pdf')).toBeInTheDocument()
    expect(await screen.findByTitle('Informe ana.pdf')).toBeInTheDocument()
  })
})
