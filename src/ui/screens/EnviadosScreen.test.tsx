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
    mail: { send: async () => {}, readThread: async (id) => threads[id] ?? [] },
    auth,
    profiles: { list: () => [], merge: () => {} },
  })
  const user = userEvent.setup()
  render(<App store={store} backup={backup} />)
  await user.click(await screen.findByRole('button', { name: 'Enviados' }))
  return { user, auth, backup, store }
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
})
