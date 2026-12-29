import { act, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { MemoryCloud } from '../../adapters/memory/MemoryCloud'
import { MemoryStorage } from '../../adapters/memory/MemoryStorage'
import { MemorySyncState } from '../../adapters/memory/MemorySyncState'
import { SyncingStorage } from '../../application/backup'
import { addPhoto, finishConsultation, selectAllPhotos } from '../../application/consultations'
import { fakeAuth } from '../../test/fakeAuth'
import { fakeImage, makeConsultation, makePatient } from '../../test/storageContract'
import { BackupController, BackupProvider } from '../backup'
import { CloseGuard } from './CloseGuard'
import { CopyBanner } from './CopyBanner'

afterEach(() => vi.restoreAllMocks())

/** Una consulta ya respaldada, con el permiso de Google vigente. */
async function setup() {
  const sync = new MemorySyncState()
  const local = new MemoryStorage()
  const cloud = new MemoryCloud()
  const auth = fakeAuth()
  let backup: BackupController | undefined
  const store = new SyncingStorage(local, sync, () => backup?.schedule())
  backup = new BackupController({
    store,
    local,
    sync,
    cloud,
    auth,
    profiles: { list: () => [], merge: () => {} },
  })
  const p = makePatient()
  const c = makeConsultation(p.id)
  await store.savePatient(p)
  await store.saveConsultation(c)
  await backup.connect()
  render(
    <BackupProvider value={backup}>
      <CopyBanner />
      <CloseGuard />
    </BackupProvider>,
  )
  const shoot = async (n: number) => {
    for (let i = 0; i < n; i++) await addPhoto(store, c.id, fakeImage(`f${i}`))
  }
  return { backup, store, cloud, auth, c, shoot }
}

/** Como apretar la X de la ventana: devuelve si el navegador preguntaría antes de cerrar. */
function close() {
  const e = new Event('beforeunload', { cancelable: true })
  act(() => void window.dispatchEvent(e))
  return e.defaultPrevented
}

describe('fotos sin copia en Drive (#127)', () => {
  it('con todo arriba se cierra sin preguntas ni avisos', async () => {
    await setup()
    expect(close()).toBe(false)
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('una foto recién tomada frena el cierre sin esperar a la próxima pasada', async () => {
    const { shoot } = await setup()
    await act(() => shoot(1))
    expect(close()).toBe(true)
    // Está subiendo con normalidad: no hay alarma en la pantalla.
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('con el permiso vencido avisa cuántas faltan, y quien se queda las sube y ve cuándo cerrar', async () => {
    const user = userEvent.setup()
    const { auth, backup, shoot } = await setup()
    auth.token = false
    await act(async () => {
      await shoot(12)
      await backup.run()
    })
    expect(screen.getByRole('alert')).toHaveTextContent('12 fotos están solo en este computador')
    expect(close()).toBe(true)
    expect(await screen.findByRole('alertdialog', { name: 'Faltan 12 fotos por subir' })).toBeInTheDocument()
    await user.click(screen.getAllByRole('button', { name: 'Subir ahora' }).at(-1)!)
    expect(await screen.findByRole('alertdialog', { name: 'Listo, ya puedes cerrar' })).toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(close()).toBe(false)
    await user.click(screen.getByRole('button', { name: 'Entendido' }))
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
  })

  it('sin internet dice que las fotos están solo en este computador', async () => {
    const onLine = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(true)
    const { shoot } = await setup()
    onLine.mockReturnValue(false)
    await act(async () => {
      window.dispatchEvent(new Event('offline'))
      await shoot(2)
    })
    expect(await screen.findByText(/2 fotos están solo en este computador/)).toBeInTheDocument()
    expect(close()).toBe(true)
  })

  it('las elegidas de una consulta terminada siguen contando hasta que están en su carpeta', async () => {
    const { store, cloud, backup, c, shoot } = await setup()
    await act(async () => {
      await shoot(3)
      await selectAllPhotos(store, await store.listPhotos(c.id), true)
      await finishConsultation(store, c)
      cloud.putFile = () => Promise.reject(new Error('Drive respondió 500'))
      await backup.run()
    })
    expect(backup.getState()).toMatchObject({ photos: 3, stuck: true })
  })

  it('sin cuenta conectada no frena, y actualizar la app tampoco', async () => {
    const { backup, shoot } = await setup()
    await act(() => shoot(1))
    backup.letReload()
    expect(close()).toBe(false)

    const otra = await setup()
    await act(async () => {
      await otra.shoot(1)
      otra.backup.disconnect()
    })
    await waitFor(() => expect(otra.backup.holdClose()).toBe(false))
  })
})
