import { describe, expect, it, vi } from 'vitest'
import { CloudUnavailable, NeedsReconnect } from '../../ports/CloudPort'
import { ANSWER_MS, escapeQ, GoogleDrive } from './GoogleDrive'

/** Drive falso a nivel HTTP: registra las llamadas y responde lo mínimo. */
function fakeFetch(status = 200) {
  const calls: { url: string; method: string; auth: string }[] = []
  let n = 0
  const f = (async (url: string, init: RequestInit = {}) => {
    calls.push({
      url,
      method: init.method ?? 'GET',
      auth: (init.headers as Record<string, string>).Authorization,
    })
    const body = url.includes('/files?q') || url.includes('files?q=') ? { files: [] } : { id: `id-${++n}` }
    return new Response(JSON.stringify(body), { status })
  }) as typeof fetch
  return { f, calls }
}

describe('GoogleDrive', () => {
  it('crea la ruta de carpetas una vez y la recuerda', async () => {
    const { f, calls } = fakeFetch()
    const drive = new GoogleDrive(
      () => 'tok',
      () => {},
      f,
    )
    const id = await drive.ensureFolder(['SisMed', "Dra. O'Higgins"])
    expect(id).toBe('id-2')
    expect(calls.filter((c) => c.method === 'POST')).toHaveLength(2)
    expect(calls[0].auth).toBe('Bearer tok')
    calls.length = 0
    expect(await drive.ensureFolder(['SisMed', "Dra. O'Higgins"])).toBe('id-2')
    expect(calls).toHaveLength(0)
  })

  it('reemplaza un archivo existente con PATCH', async () => {
    const { f, calls } = fakeFetch()
    const drive = new GoogleDrive(
      () => 'tok',
      () => {},
      f,
    )
    await drive.putFile('carpeta', 'consulta.json', new Blob(['{}']), 'archivo-1')
    expect(calls[0]).toMatchObject({ method: 'PATCH' })
    expect(calls[0].url).toContain('/files/archivo-1?uploadType=multipart')
  })

  it('manda un archivo a la papelera, y si ya no existe no falla (#82)', async () => {
    const { f, calls } = fakeFetch()
    const drive = new GoogleDrive(
      () => 'tok',
      () => {},
      f,
    )
    await drive.trashFile('foto-1')
    expect(calls[0]).toMatchObject({ method: 'PATCH' })
    expect(calls[0].url).toContain('/drive/v3/files/foto-1')
    const gone = new GoogleDrive(
      () => 'tok',
      () => {},
      fakeFetch(404).f,
    )
    await expect(gone.trashFile('foto-2')).resolves.toBeUndefined()
  })

  it('archivos ocultos: reemplaza por id, busca por nombre si ya no está y borra para siempre (#95)', async () => {
    const { f, calls } = fakeFetch()
    const drive = new GoogleDrive(
      () => 'tok',
      () => {},
      (async (url: string, init?: RequestInit) =>
        url.includes('/files/viejo') ? new Response('{}', { status: 404 }) : f(url, init)) as typeof fetch,
    )
    await drive.putAppFile('abierta-1.json', new Blob(['{}']), 'id-9')
    expect(calls[0]).toMatchObject({ method: 'PATCH', url: expect.stringContaining('/files/id-9?') })
    calls.length = 0
    await drive.putAppFile('abierta-1.json', new Blob(['{}']), 'viejo')
    expect(calls.map((c) => c.method)).toEqual(['GET', 'POST'])
    calls.length = 0
    await drive.deleteAppFile('id-9')
    expect(calls[0]).toMatchObject({ method: 'DELETE', url: expect.stringContaining('/files/id-9') })
    await expect(drive.deleteAppFile('viejo')).resolves.toBeUndefined()
  })

  it('algo en la papelera cuenta como que no está (#95)', async () => {
    const info = (body: object, status = 200) =>
      new GoogleDrive(
        () => 'tok',
        () => {},
        (async () => new Response(JSON.stringify(body), { status })) as typeof fetch,
      ).fileInfo('x')
    expect(await info({ modifiedTime: 'm', trashed: false })).toEqual({ modifiedTime: 'm' })
    expect(await info({ modifiedTime: 'm', trashed: true })).toBeUndefined()
    expect(await info({}, 404)).toBeUndefined()
  })

  it('abre una subida en la carpeta y comparte el archivo con enlace (#83)', async () => {
    const calls: { url: string; method: string; body?: string }[] = []
    const f = (async (url: string, init: RequestInit = {}) => {
      calls.push({ url, method: init.method ?? 'GET', body: init.body as string | undefined })
      if (url.includes('uploadType=resumable'))
        return new Response(null, {
          status: 200,
          headers: { Location: 'https://www.googleapis.com/upload/sesion' },
        })
      if (url.includes('webViewLink'))
        return new Response(JSON.stringify({ webViewLink: 'https://drive/ver' }))
      return new Response('{}')
    }) as typeof fetch
    const drive = new GoogleDrive(
      () => 'tok',
      () => {},
      f,
    )
    expect(await drive.startUpload('carpeta-1', 'Video del celular 10.42')).toBe(
      'https://www.googleapis.com/upload/sesion',
    )
    expect(JSON.parse(calls[0].body!)).toEqual({ name: 'Video del celular 10.42', parents: ['carpeta-1'] })
    expect(await drive.shareLink('archivo-9')).toBe('https://drive/ver')
    expect(calls[1]).toMatchObject({
      method: 'POST',
      url: expect.stringContaining('/files/archivo-9/permissions'),
    })
    expect(JSON.parse(calls[1].body!)).toEqual({ role: 'reader', type: 'anyone' })
  })

  it('un 401 invalida el token y pide reconectar', async () => {
    const { f } = fakeFetch(401)
    let invalidated = false
    const drive = new GoogleDrive(
      () => 'tok',
      () => (invalidated = true),
      f,
    )
    await expect(drive.readAppFile('perfiles.json')).rejects.toBeInstanceOf(NeedsReconnect)
    expect(invalidated).toBe(true)
  })

  it('escapa comillas en las búsquedas', () => {
    expect(escapeQ("O'Higgins")).toBe("O\\'Higgins")
  })

  it('dos subidas a la vez no crean la misma carpeta dos veces (#133)', async () => {
    localStorage.clear()
    const { f, calls } = fakeFetch()
    const drive = new GoogleDrive(
      () => 'tok',
      () => {},
      f,
    )
    const [a, b, c] = await Promise.all([
      drive.ensureFolder(['SisMed', 'Ana', 'Uno']),
      drive.ensureFolder(['SisMed', 'Ana', 'Uno']),
      drive.ensureFolder(['SisMed', 'Ana', 'Dos']),
    ])
    expect(a).toBe(b)
    expect(c).not.toBe(a)
    expect(calls.filter((x) => x.method === 'POST')).toHaveLength(4)
    calls.length = 0
    await drive.ensureFolder(['SisMed', 'Ana', 'Dos'])
    expect(calls).toHaveLength(0)
  })

  it('una petición sin respuesta no deja la subida pegada, y un Drive lleno se dice así (#133)', async () => {
    const limits: number[] = []
    const timeout = vi.spyOn(AbortSignal, 'timeout').mockImplementation((ms) => {
      limits.push(ms)
      return AbortSignal.abort()
    })
    const hung = ((_: string, init: RequestInit) =>
      new Promise((_ok, fail) => {
        if (init.signal?.aborted) fail(init.signal.reason)
      })) as typeof fetch
    const drive = (f: typeof fetch) =>
      new GoogleDrive(
        () => 'tok',
        () => {},
        f,
      )
    await expect(drive(hung).fileInfo('x')).rejects.toBeInstanceOf(CloudUnavailable)
    // Un archivo grande tiene más tiempo: no se corta a una conexión lenta.
    const big = new Blob([new Uint8Array(3_000_001)])
    await expect(drive(hung).putFile('c', 'a.pdf', big)).rejects.toBeInstanceOf(CloudUnavailable)
    expect(limits).toEqual([ANSWER_MS, ANSWER_MS + 120_001])
    timeout.mockRestore()

    const says = (status: number, reason: string) =>
      (async () =>
        new Response(JSON.stringify({ error: { errors: [{ reason }] } }), {
          status,
        })) as unknown as typeof fetch
    await expect(drive(says(403, 'storageQuotaExceeded')).fileInfo('x')).rejects.toThrow('está lleno')
    await expect(drive(says(403, 'userRateLimitExceeded')).fileInfo('x')).rejects.toBeInstanceOf(
      CloudUnavailable,
    )
  })
})
