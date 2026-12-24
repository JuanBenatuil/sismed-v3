import { act, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { MemoryCloud } from '../adapters/memory/MemoryCloud'
import { MemoryStorage } from '../adapters/memory/MemoryStorage'
import { MemorySyncState } from '../adapters/memory/MemorySyncState'
import { SyncingStorage } from '../application/backup'
import { addPhoto } from '../application/consultations'
import { CloudUnavailable } from '../ports/CloudPort'
import { fakeAuth } from '../test/fakeAuth'
import { fakeImage, makeConsultation, makePatient } from '../test/storageContract'
import { BackupController, BackupProvider, STALL_MS } from './backup'
import { BackupStatus } from './components/BackupStatus'
import { CloseGuard } from './components/CloseGuard'

beforeEach(() => localStorage.clear())
afterEach(() => vi.restoreAllMocks())

/** Una cuenta conectada y `n` informes recién importados, uno por paciente. */
async function setup(n: number) {
  const sync = new MemorySyncState()
  const local = new MemoryStorage()
  const cloud = new MemoryCloud()
  const store = new SyncingStorage(local, sync)
  const auth = fakeAuth()
  const open = () =>
    new BackupController({ store, local, sync, cloud, auth, profiles: { list: () => [], merge: () => {} } })
  const backup = open()
  await backup.connect()
  for (let i = 0; i < n; i++) {
    const p = makePatient()
    await store.savePatient(p)
    const at = p.createdAt
    const imported = { fileName: `informe ${i}.pdf`, hash: String(i) }
    const c = makeConsultation(p.id, { status: 'terminada', imported, createdAt: at, updatedAt: at })
    await store.saveConsultation(c)
    await store.saveReportFile(c.id, new Blob(['%PDF'], { type: 'application/pdf' }))
  }
  const show = (b: BackupController) =>
    render(
      <BackupProvider value={b}>
        <BackupStatus onConnect={() => {}} />
        <CloseGuard />
      </BackupProvider>,
    )
  const shoot = async () => {
    const p = makePatient({ runBody: 7654321 })
    const c = makeConsultation(p.id)
    await store.savePatient(p)
    await store.saveConsultation(c)
    await addPhoto(store, c.id, fakeImage('f'))
  }
  return { sync, store, cloud, backup, open, show, shoot }
}

/** Deja pasar solo los primeros `n` PDF; después la nube falla con `error`. */
function failAfter(cloud: MemoryCloud, n: number, error: () => Error) {
  const put = cloud.putFile.bind(cloud)
  let done = 0
  cloud.putFile = async (...args) => {
    if (done >= n) throw error()
    done++
    return put(...args)
  }
}

function close() {
  const e = new Event('beforeunload', { cancelable: true })
  act(() => void window.dispatchEvent(e))
  return e.defaultPrevented
}

describe('subir una importación (#133)', () => {
  it('dice cuántos informes van, no frena el cierre y sigue la cuenta al volver a abrir', async () => {
    const { backup, cloud, open, show } = await setup(12)
    failAfter(cloud, 8, () => new Error('Drive respondió 500'))
    await backup.run()
    expect(backup.getState()).toMatchObject({ urgent: 0, imports: { left: 4, total: 12 } })
    expect(backup.holdClose()).toBe(false)

    const again = open()
    show(again)
    expect(close()).toBe(false)
    cloud.fail = () => new CloudUnavailable()
    await act(() => again.run())
    expect(screen.getByRole('status')).toHaveTextContent('La subida no avanza')
    expect(screen.getByRole('status')).toHaveTextContent('Drive no responde')
    expect(again.getState().imports).toMatchObject({ left: 4, total: 12 })
  })

  it('mientras sube muestra el avance; al terminar, la copia está al día', async () => {
    const { backup, cloud, show } = await setup(12)
    show(backup)
    const seen = new Set<string>()
    backup.subscribe(() => void seen.add(screen.getAllByRole('status')[0].textContent ?? ''))
    await act(() => backup.run())
    expect([...seen].some((t) => /Subiendo informes\d+ de 12 importados/.test(t))).toBe(true)
    expect(screen.getByRole('status')).toHaveTextContent('Copia en Drive al día')
    expect([...cloud.files.values()].filter((f) => f.name.endsWith('.pdf'))).toHaveLength(12)
    expect([...cloud.appFiles.keys()].filter((n) => n.startsWith('terminada-'))).toHaveLength(12)
  })

  it('una foto tomada a mitad de la importación sube antes que el resto y sí frena el cierre', async () => {
    const { backup, cloud, show, shoot } = await setup(40)
    show(backup)
    const put = cloud.putFile.bind(cloud)
    let pdfs = 0
    let asked = false
    cloud.putFile = async (...args) => {
      if (++pdfs === 5) {
        await shoot()
        backup.schedule(0) // lo que hace la app con cada cambio
        await waitFor(() => expect(backup.getState().photos).toBe(1))
        asked = close()
        await new Promise((ok) => setTimeout(ok, 5))
      }
      return put(...args)
    }
    let before = 0
    const hide = cloud.putAppFile.bind(cloud)
    cloud.putAppFile = async (...args) => {
      if (args[0].startsWith('foto-')) before = pdfs
      return hide(...args)
    }
    await act(() => backup.run())
    expect(asked).toBe(true)
    const dialog = await screen.findByRole('alertdialog')
    await waitFor(() => expect(backup.getState().pending).toBe(0))
    // Esperó solo a los cuatro informes que ya estaban subiendo, no a los cuarenta.
    expect(before).toBe(8)
    expect(dialog).toHaveTextContent('Listo, ya puedes cerrar')
  })

  it('con el Drive lleno no insiste con todos: lo dice y reintenta', async () => {
    const { backup, cloud, sync, show } = await setup(30)
    show(backup)
    let tries = 0
    cloud.putFile = async () => {
      tries++
      throw new Error('El Google Drive está lleno. Libera espacio.')
    }
    await act(() => backup.run())
    expect(tries).toBeLessThanOrEqual(4)
    expect(screen.getByRole('status')).toHaveTextContent('El Google Drive está lleno')
    expect((await sync.list()).filter((i) => i.kind === 'pdf')).toHaveLength(30)
  })

  it('si en un minuto nada sube, avisa aunque ninguna petición haya fallado', async () => {
    const { backup, sync, store, cloud } = await setup(0)
    const p = makePatient()
    const c = makeConsultation(p.id)
    await store.savePatient(p)
    await store.saveConsultation(c)
    await backup.run()
    // Otro PC cambia la misma ficha justo antes de cada subida: siempre queda para la próxima.
    await store.saveConsultation({ ...c, reason: 'Control' })
    const info = cloud.fileInfo.bind(cloud)
    cloud.fileInfo = async (id) => (await info(id)) && { modifiedTime: '2030-01-01T00:00:00.000Z' }
    await backup.run()
    expect(backup.getState().stuck).toBe(false)
    vi.spyOn(performance, 'now').mockReturnValue(performance.now() + STALL_MS + 1)
    await backup.run()
    expect(backup.getState()).toMatchObject({ stuck: true, urgent: 1 })
    expect(await sync.list()).toHaveLength(1)
  })
})
