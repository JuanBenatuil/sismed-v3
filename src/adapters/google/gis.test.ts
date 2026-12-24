import { beforeEach, describe, expect, it, vi } from 'vitest'

type Reply = { access_token: string; expires_in: number; scope: string }

/** Google falso: anota qué permisos se piden y responde con los que el médico dejó marcados. */
async function setup() {
  const asked: string[] = []
  let granted = (scopes: string) => scopes
  let callback: (r: Reply) => void
  const oauth2 = {
    initTokenClient: (o: { callback: typeof callback }) => {
      callback = o.callback
      return {
        requestAccessToken: (r: { scope: string }) => {
          asked.push(r.scope)
          callback({ access_token: 'tok', expires_in: 3600, scope: granted(r.scope) })
        },
      }
    },
    revoke: () => {},
  }
  vi.stubGlobal('google', { accounts: { oauth2 } })
  vi.resetModules()
  const gis = await import('./gis')
  return { gis, asked, grant: (fn: typeof granted) => (granted = fn) }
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
    await gis.requestToken('', true)
    expect(gis.trackingGranted()).toBe(true)
    await gis.requestToken('')
    expect(asked[1]).toContain(gis.TRACK_SCOPE)
    gis.disconnect()
    expect(gis.trackingGranted()).toBe(false)
  })

  it('si el médico no lo marca, el acceso sirve igual y no se vuelve a pedir solo', async () => {
    const { gis, asked, grant } = await setup()
    grant((scopes) => scopes.replace(` ${gis.TRACK_SCOPE}`, ''))
    await gis.requestToken('', true)
    expect(gis.validToken()).toBe('tok')
    expect(gis.trackingGranted()).toBe(false)
    await gis.requestToken('')
    expect(asked[1]).not.toContain(gis.TRACK_SCOPE)
  })
})
