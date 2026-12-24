import { describe, expect, it } from 'vitest'
import { REPLY_MAX, replyText, withoutQuoted, type MailPart } from './replyText'

const b64 = (bytes: Uint8Array) =>
  btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '')
const part = (mimeType: string, text: string): MailPart => ({
  mimeType,
  filename: '',
  body: { data: b64(new TextEncoder().encode(text)) },
})
const plain = (text: string) => replyText(part('text/plain', text)).text
const html = (text: string) => replyText(part('text/html', text)).text

describe('texto de la respuesta del paciente (#139)', () => {
  it('muestra solo lo que escribió, sin el informe citado', () => {
    expect(
      plain(
        'Acuso recibo, gracias\r\n\r\nEl jue, 24 de dic de 2026, 6:13 pm, Dra. Ficticia <\r\ndra@ejemplo.cl> escribió:\r\n\r\n> Estimado:\r\n>\r\n> Le envío el informe\r\n',
      ),
    ).toBe('Acuso recibo, gracias')
    expect(plain('Ok\n\n-------- Mensaje original --------\nDe: Dra.\nHola')).toBe('Ok')
    expect(plain('Ok\n\nDe: Dra. <d@ejemplo.cl>\nEnviado: jueves\nPara: yo\nHola')).toBe('Ok')
    expect(plain('On Thu, Dec 24, 2026 at 6:13 PM Dra <d@ejemplo.cl> wrote:\n> Hola\n\nEscribo abajo')).toBe(
      'Escribo abajo',
    )
  })

  it('no borra lo que solo se parece a una cita, ni deja la ventana vacía', () => {
    expect(plain('El doctor me dijo que volviera.\nDe: nada')).toBe(
      'El doctor me dijo que volviera.\nDe: nada',
    )
    expect(plain('> todo citado')).toBe('> todo citado')
    expect(withoutQuoted('')).toBe('')
  })

  it('de un correo con HTML saca texto, sin scripts ni imágenes', () => {
    expect(
      html(
        '<style>p{color:red}</style><p>Hola\n doctora</p><div>Gracias<br>Ana</div><img src=x onerror=alert(1)><script>alert(1)</script><div class="gmail_quote">El jue escribió:<blockquote>Informe</blockquote></div>',
      ),
    ).toBe('Hola doctora\nGracias\nAna')
    expect(plain('<b>hola</b>')).toBe('<b>hola</b>')
  })

  it('prefiere el texto simple, cuenta los adjuntos y corta lo larguísimo', () => {
    const r = replyText({
      mimeType: 'multipart/mixed',
      parts: [
        {
          mimeType: 'multipart/alternative',
          parts: [part('text/plain', 'Simple'), part('text/html', '<p>Otro')],
        },
        { ...part('text/plain', 'no es el mensaje'), filename: 'nota.txt' },
        { mimeType: 'image/jpeg', filename: 'foto.jpg', body: {} },
      ],
    })
    expect(r).toEqual({ text: 'Simple', attachments: 2 })
    expect(plain('a'.repeat(REPLY_MAX + 50))).toHaveLength(REPLY_MAX + 1)
    expect(replyText({})).toEqual({ text: '', attachments: 0 })
  })

  it('entiende tildes de correos antiguos', () => {
    const latin = { mimeType: 'text/plain', body: { data: b64(Uint8Array.from([0x53, 0xed])) } }
    expect(replyText(latin).text).toBe('Sí')
  })
})
