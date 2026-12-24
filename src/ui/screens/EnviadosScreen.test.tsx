import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { MemoryCloud } from '../../adapters/memory/MemoryCloud'
import { MemoryStorage } from '../../adapters/memory/MemoryStorage'
import { MemorySyncState } from '../../adapters/memory/MemorySyncState'
import { SyncingStorage } from '../../application/backup'
import type { ThreadMessage } from '../../domain/delivery'
import { fakeAuth } from '../../test/fakeAuth'
import { seedProfile } from '../../test/profiles'
import { makeConsultation, makePatient } from '../../test/storageContract'
import { App } from '../App'
import { BackupController } from '../backup'

const at = (hoursAgo: number) => new Date(Date.now() - hoursAgo * 3_600_000).toISOString()

async function setup(threads: Record<string, ThreadMessage[]> = {}) {
  seedProfile()
  const local = new MemoryStorage()
  const sync = new MemorySyncState()
  const store = new SyncingStorage(local, sync)
  const auth = fakeAuth()
  const broken = { on: false }
  await auth.connect()
  const add = async (name: string, thread: string) => {
    const p = makePatient({ name, email: `${thread}@ejemplo.cl` })
    await store.savePatient(p)
    const sent = { status: 'enviada' as const, sentTo: p.email, sentAt: at(50), finishedAt: at(50) }
    await store.saveConsultation(makeConsultation(p.id, { ...sent, mailThreads: [thread] }))
  }
  await add('Ana Contesta', 'a')
  await add('Beto Rebota', 'b')
  await add('Carla Callada', 'c')
  const backup = new BackupController({
    store,
    local,
    sync,
    cloud: new MemoryCloud(),
    mail: {
      send: async () => {},
      readThread: async (id) => threads[id] ?? [],
      readReply: async (id) => {
        if (broken.on) throw new Error('Gmail respondió 500')
        return { thread: 'a', at: at(40), from: 'ana@ejemplo.cl', text: `<b>${id}</b>`, attachments: 1 }
      },
      threadUrl: (id) => `https://correo.ejemplo/${id}`,
    },
    auth,
    profiles: { list: () => [], merge: () => {} },
  })
  const user = userEvent.setup()
  render(<App store={store} backup={backup} />)
  await user.click(await screen.findByRole('button', { name: 'Enviados' }))
  return { user, auth, backup, store, broken }
}

describe('Enviados (#125)', () => {
  it('al activar el seguimiento separa quién respondió, qué rebotó y qué sigue sin respuesta', async () => {
    const own: ThreadMessage = { kind: 'propio', at: at(50) }
    const { user } = await setup({
      a: [own, { kind: 'respuesta', at: at(40) }],
      b: [own, { kind: 'rebote', at: at(49) }],
      c: [own],
    })
    const waiting = await screen.findByRole('list', { name: 'Informes por confirmar' })
    expect(within(waiting).getAllByRole('listitem')).toHaveLength(3)
    await user.click(screen.getByRole('button', { name: 'Activar seguimiento' }))

    const received = screen.getByRole('list', { name: 'Informes recibidos' })
    expect(await within(received).findByText('Ana Contesta')).toBeVisible()
    const rows = within(waiting).getAllByRole('listitem')
    expect(rows).toHaveLength(2)
    expect(rows[0]).toHaveTextContent(/Beto Rebota.*rebotó/)
    expect(rows[1]).toHaveTextContent(/Carla Callada.*Sin respuesta · 2 días/)
    expect(screen.getByText(/Respuestas revisadas a las/)).toBeVisible()

    // Desde el rebote se llega a la consulta, y la flecha vuelve a Enviados.
    await user.click(screen.getByRole('button', { name: 'Corregir el correo de Beto Rebota' }))
    expect(await screen.findByRole('heading', { name: 'Beto Rebota' })).toBeVisible()
    await user.click(screen.getByRole('button', { name: /Volver/ }))
    expect(await screen.findByRole('heading', { name: 'Enviados' })).toBeVisible()
  })

  it('si Google no da el permiso lo dice y todo sigue funcionando a mano', async () => {
    const { user, auth } = await setup()
    auth.enableTracking = async () => false
    await user.click(await screen.findByRole('button', { name: 'Activar seguimiento' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Google no dio el permiso')

    await user.click(screen.getByRole('button', { name: 'Marcar recibido el informe de Carla Callada' }))
    const received = screen.getByRole('list', { name: 'Informes recibidos' })
    expect(await within(received).findByText('Carla Callada')).toBeVisible()
    await user.click(screen.getByRole('button', { name: 'Quitar la marca de Carla Callada' }))
    expect(
      await screen.findByRole('button', { name: 'Marcar recibido el informe de Carla Callada' }),
    ).toBeVisible()
  })

  it('muestra lo que respondió como texto, pidiendo antes el permiso (#139)', async () => {
    const own: ThreadMessage = { kind: 'propio', at: at(50) }
    const { user, auth, store, broken } = await setup({
      a: [own, { kind: 'respuesta', at: at(40), id: 'gracias' }],
    })
    await user.click(await screen.findByRole('button', { name: 'Activar seguimiento' }))
    const see = await screen.findByRole('button', { name: 'Ver la respuesta de Ana Contesta' })

    // Sin el permiso: se explica, y si no lo da el seguimiento sigue.
    const enable = auth.enableReading
    auth.enableReading = async () => false
    await user.click(see)
    const dialog = screen.getByRole('dialog', { name: 'Respuesta de Ana Contesta' })
    expect(within(dialog).getByRole('link', { name: 'Abrir en Gmail' })).toHaveAttribute(
      'href',
      'https://correo.ejemplo/a',
    )
    await user.click(within(dialog).getByRole('button', { name: 'Permitir leerla aquí' }))
    expect(await within(dialog).findByRole('alert')).toHaveTextContent('Google no dio el permiso')
    expect(auth.canTrack()).toBe(true)

    // Con el permiso: un fallo se puede reintentar, y el HTML se ve como texto.
    auth.enableReading = enable
    broken.on = true
    await user.click(within(dialog).getByRole('button', { name: 'Permitir leerla aquí' }))
    expect(await within(dialog).findByText('No se pudo leer la respuesta en Gmail.')).toBeVisible()
    broken.on = false
    auth.token = false
    await user.click(within(dialog).getByRole('button', { name: 'Reintentar' }))
    expect(await within(dialog).findByText('<b>gracias</b>')).toBeVisible()
    expect(auth.renewals).toBe(1)
    expect(dialog).toHaveTextContent('ana@ejemplo.cl')
    expect(dialog).toHaveTextContent('Trae un archivo adjunto')

    // No queda guardado en ninguna parte.
    expect(JSON.stringify(await store.listSentConsultations(at(100)))).not.toContain('gracias')
    await user.click(within(dialog).getByRole('button', { name: 'Cerrar' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })
})
