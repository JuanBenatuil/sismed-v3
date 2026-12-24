import { describe, expect, it } from 'vitest'
import { NeedsReconnect } from '../../ports/CloudPort'
import { GmailMail } from './GmailMail'
import { buildMime } from './mime'

const mail = {
  to: 'paciente@ejemplo.cl',
  subject: 'Informe de Nasofibroscopía',
  text: 'Hola:\nAdjunto el informe.',
  attachment: { name: 'Informe ñandú.pdf', content: new Blob(['%PDF-1.7'], { type: 'application/pdf' }) },
}

const decode = (b: string) => new TextDecoder().decode(Uint8Array.from(atob(b), (c) => c.charCodeAt(0)))

/** Asunto tal como lo arma el programa de correo: une los trozos codificados. */
const subjectOf = (raw: string) =>
  [...raw.match(/Subject: (.+(?:\r\n .+)*)/)![1].matchAll(/=\?UTF-8\?B\?(.+?)\?=/g)]
    .map((m) => decode(m[1]))
    .join('')

describe('correo MIME', () => {
  it('parte un asunto largo en trozos cortos sin romper letras (#120)', async () => {
    const subject = 'Informe de su examen 🩺 ñandú, '.repeat(6).trim()
    const raw = await buildMime({ ...mail, subject }, 'B')
    expect(subjectOf(raw)).toBe(subject)
    for (const line of raw.split('\r\n').slice(1, 8)) expect(line.length).toBeLessThanOrEqual(90)
  })

  it('lleva texto y PDF adjunto, con tildes bien codificadas', async () => {
    const raw = await buildMime(mail, 'B')
    expect(raw).toContain('To: paciente@ejemplo.cl\r\n')
    expect(subjectOf(raw)).toBe('Informe de Nasofibroscopía')
    expect(raw).toContain('Content-Disposition: attachment; filename="=?UTF-8?B?')
    const parts = raw.split('--B')
    expect(decode(parts[1].split('\r\n\r\n')[1].replace(/\r\n/g, ''))).toBe('Hola:\r\nAdjunto el informe.')
    expect(decode(parts[2].split('\r\n\r\n')[1].replace(/\r\n/g, ''))).toBe('%PDF-1.7')
  })

  it('con firma lleva texto, HTML y el logo dentro del correo, además del PDF (#126)', async () => {
    const raw = await buildMime(
      { ...mail, html: '<p>Hola ñ</p>', logo: 'data:image/png;base64,iVBORw==' },
      'B',
    )
    const tipos = [...raw.matchAll(/^Content-Type: ([^;\r]+)/gm)].map((m) => m[1])
    expect(tipos).toEqual([
      'multipart/mixed',
      'multipart/related',
      'multipart/alternative',
      'text/plain',
      'text/html',
      'image/png',
      'application/pdf',
    ])
    expect(raw).toContain('Content-ID: <logo@sismed>\r\nContent-Disposition: inline')
    const html = raw.split('Content-Type: text/html')[1].split('\r\n\r\n')[1]
    expect(decode(html.replace(/\r\n/g, ''))).toBe('<p>Hola ñ</p>')
    for (const b of ['B', 'r-B', 'a-B']) expect(raw).toContain(`\r\n--${b}--\r\n`)
  })

  it('no deja inyectar encabezados con saltos de línea', async () => {
    const raw = await buildMime({ ...mail, to: 'a@ejemplo.cl\r\nBcc: otro@ejemplo.cl' }, 'B')
    expect(raw).not.toMatch(/\r\nBcc:/)
  })
})

describe('GmailMail', () => {
  it('envía el correo crudo con el token y pide reconectar ante 401', async () => {
    const calls: RequestInit[] = []
    let status = 200
    const f = (async (_url: string, init: RequestInit) => {
      calls.push(init)
      return new Response('{}', { status })
    }) as typeof fetch
    const gmail = new GmailMail(
      () => 'tok',
      () => {},
      f,
    )
    await gmail.send(mail)
    expect(calls[0].headers).toMatchObject({
      Authorization: 'Bearer tok',
      'Content-Type': 'application/json',
    })
    const raw = JSON.parse(calls[0].body as string).raw as string
    expect(raw).not.toMatch(/[+/=]/)
    expect(atob(raw.replace(/-/g, '+').replace(/_/g, '/'))).toContain('To: paciente@ejemplo.cl')
    status = 401
    await expect(gmail.send(mail)).rejects.toBeInstanceOf(NeedsReconnect)
  })
})
