import { describe, expect, it } from 'vitest'
import { NeedsReconnect } from '../../ports/CloudPort'
import { escapeQ, GoogleDrive } from './GoogleDrive'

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
})
