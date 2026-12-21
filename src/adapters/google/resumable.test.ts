import { describe, expect, it } from 'vitest'
import { receivedFrom, uploadInChunks, uploadStatus } from './resumable'

const URL_ = 'https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&upload_id=x'
const done = () => new Response(JSON.stringify({ id: 'f1', name: 'Video', size: '10' }), { status: 200 })
const partial = (last?: number) =>
  new Response(null, { status: 308, headers: last === undefined ? {} : { Range: `bytes=0-${last}` } })

describe('subida resumible de Drive (#83)', () => {
  it('lee cuánto llegó', () => {
    expect(receivedFrom('bytes=0-1048575')).toBe(1048576)
    expect(receivedFrom(null)).toBe(0)
  })

  it('el estado distingue recibiendo, listo y vencido', async () => {
    expect(await uploadStatus(URL_, (async () => partial(4)) as typeof fetch)).toEqual({
      state: 'receiving',
      received: 5,
    })
    expect(await uploadStatus(URL_, (async () => done()) as typeof fetch)).toEqual({
      state: 'done',
      file: { id: 'f1', name: 'Video', mimeType: undefined, size: 10 },
    })
    const gone = async () => new Response(null, { status: 404 })
    expect(await uploadStatus(URL_, gone as typeof fetch)).toEqual({ state: 'expired' })
  })

  it('sube por trozos con su rango y avisa el avance', async () => {
    const ranges: string[] = []
    const replies = [partial(3), partial(7), done()]
    const f = (async (_u: string, init: RequestInit) => {
      ranges.push((init.headers as Record<string, string>)['Content-Range'])
      return replies.shift()!
    }) as typeof fetch
    const sent: number[] = []
    const file = await uploadInChunks(URL_, new Blob(['0123456789']), (n) => sent.push(n), f, 4)
    expect(ranges).toEqual(['bytes 0-3/10', 'bytes 4-7/10', 'bytes 8-9/10'])
    expect(sent).toEqual([4, 8, 10])
    expect(file.id).toBe('f1')
  })

  it('si se corta la red, pregunta hasta dónde llegó y sigue desde ahí', async () => {
    const calls: string[] = []
    let failed = false
    const f = (async (_u: string, init: RequestInit) => {
      const range = (init.headers as Record<string, string>)['Content-Range']
      calls.push(range)
      if (range === 'bytes 4-7/10' && !failed) {
        failed = true
        throw new TypeError('Failed to fetch')
      }
      if (range === 'bytes */*') return partial(5)
      return range === 'bytes 6-9/10' ? done() : partial(3)
    }) as typeof fetch
    const file = await uploadInChunks(URL_, new Blob(['0123456789']), undefined, f, 4)
    expect(calls).toEqual(['bytes 0-3/10', 'bytes 4-7/10', 'bytes */*', 'bytes 6-9/10'])
    expect(file.id).toBe('f1')
  })
})
