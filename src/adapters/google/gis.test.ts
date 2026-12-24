import { beforeEach, describe, expect, it, vi } from 'vitest'

type Reply = { access_token: string; expires_in: number; scope: string }

/** Google falso: anota qué permisos se piden y responde con los que el médico dejó marcados. */
async function setup() {
  const asked: string[] = []
  const merged: (boolean | undefined)[] = []
  let granted = (scopes: string) => scopes
  let callback: (r: Reply) => void
  const oauth2 = {
    initTokenClient: (o: { callback: typeof callback }) => {
      callback = o.callback
      return {
        requestAccessToken: (r: { scope: string; include_granted_scopes?: boolean }) => {
          asked.push(r.scope)
          merged.push(r.include_granted_scopes)
          callback({ access_token: `tok${asked.length}`, expires_in: 3600, scope: granted(r.scope) })
        },
      }
    },
    revoke: () => {},
  }
  vi.stubGlobal('google', { accounts: { oauth2 } })
  vi.resetModules()
  const gis = await import('./gis')
  return { gis, asked, merged, grant: (fn: typeof granted) => (granted = fn) }
}

describe('permiso de seguimiento (#125)', () => {
  beforeEach(() => localStorage.clear())

  it('no se pide al conectar ni al renovar mientras no se active', async () => {
    const { gis, asked } = await setup()
    await gis.requestToken('select_account')
    await gis.requestToken('')
    expect(asked.join(' ')).not.toContain(gis.TRACK_SCOPE)
    expect(gis.trackingGranted()).toBe(false)
  })

  it('una vez dado se mantiene al renovar, y se olvida al desconectar', async () => {
    const { gis, asked } = await setup()
    await gis.requestToken('', { tracking: true })
    expect(gis.trackingGranted()).toBe(true)
    await gis.requestToken('')
    expect(asked[1]).toContain(gis.TRACK_SCOPE)
    gis.disconnect()
    expect(gis.trackingGranted()).toBe(false)
  })

  it('si el médico no lo marca, el acceso sirve igual y no se vuelve a pedir solo', async () => {
    const { gis, asked, grant } = await setup()
    grant((scopes) => scopes.replace(` ${gis.TRACK_SCOPE}`, ''))
    await gis.requestToken('', { tracking: true })
    expect(gis.validToken()).toBe('tok1')
    expect(gis.trackingGranted()).toBe(false)
    await gis.requestToken('')
    expect(asked[1]).not.toContain(gis.TRACK_SCOPE)
  })
})

describe('permiso para leer respuestas (#139)', () => {
  beforeEach(() => localStorage.clear())

  it('reemplaza al de seguimiento: los dos juntos harían que Gmail niegue el texto', async () => {
    const { gis, asked, merged } = await setup()
    await gis.requestToken('', { tracking: true })
    await gis.requestToken('', { reading: true })
    await gis.requestToken('')
    for (const i of [1, 2]) {
      expect(asked[i]).toContain(gis.READ_SCOPE)
      expect(asked[i]).not.toContain(gis.TRACK_SCOPE)
    }
    // Lo de siempre no cambia para quien no lee respuestas.
    expect(merged).toEqual([undefined, false, false])
    expect([gis.readingGranted(), gis.trackingGranted()]).toEqual([true, true])
    gis.disconnect()
    expect(gis.readingGranted()).toBe(false)
  })

  it('si no lo da, el acceso y el seguimiento quedan como estaban', async () => {
    const { gis, asked, grant } = await setup()
    await gis.requestToken('', { tracking: true })
    grant((scopes) => scopes.replace(` ${gis.READ_SCOPE}`, ''))
    await gis.requestToken('', { reading: true })
    expect(gis.validToken()).toBe('tok1')
    expect([gis.readingGranted(), gis.trackingGranted()]).toEqual([false, true])
    await gis.requestToken('')
    expect(asked[2]).toContain(gis.TRACK_SCOPE)
  })

  it('un acceso con los dos permisos no cuenta como lectura', async () => {
    const { gis, grant } = await setup()
    grant((scopes) => `${scopes} ${gis.TRACK_SCOPE}`)
    await gis.requestToken('', { reading: true })
    expect([gis.readingGranted(), gis.trackingGranted()]).toEqual([false, true])
  })
})
