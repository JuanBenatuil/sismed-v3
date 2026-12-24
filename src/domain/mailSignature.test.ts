import { describe, expect, it } from 'vitest'
import { EMPTY_LETTERHEAD } from './letterhead'
import { composeMail, withoutClosing } from './mailSignature'
import { BASIC_DESIGN } from './pdfDesign'

const letterhead = {
  ...EMPTY_LETTERHEAD,
  name: 'Dra. Ana Pérez',
  specialty: 'Otorrinolaringología',
  address: 'Av. Ejemplo 123',
  phone: '+56 2 2345 6789',
  email: 'consulta@ejemplo.cl',
}
const colors = BASIC_DESIGN.colors
const logo = { dataUrl: 'data:image/png;base64,AAAA', width: 80, height: 60 }
const mensaje = 'Hola Marcela:\n\nAdjunto su informe.\n\nSaludos cordiales,\nDra. Ana Pérez'

describe('firma al pie del correo (#126)', () => {
  it('sin firma, el correo sale solo en texto como antes', () => {
    expect(composeMail(mensaje)).toEqual({ text: mensaje })
    expect(composeMail(mensaje, { letterhead: EMPTY_LETTERHEAD, colors })).toEqual({ text: mensaje })
  })

  it('un enlace escrito en el mensaje llega como enlace, con firma y sin ella', () => {
    const url = 'https://share.google/abcDEF123?a=1&b=2'
    const escrito = `Pinche el siguiente Link ${url} para opinar. Más en www.ejemplo.cl.`
    for (const firma of [{ letterhead, colors }, undefined]) {
      const { html, text } = composeMail(escrito, firma)
      expect(html).toContain(
        '<a href="https://share.google/abcDEF123?a=1&amp;b=2">https://share.google/abcDEF123?a=1&amp;b=2</a> para',
      )
      expect(html).toContain('<a href="https://www.ejemplo.cl">www.ejemplo.cl</a>.')
      expect(text.startsWith(escrito)).toBe(true)
    }
    // Lo demás sigue como texto aunque parezca HTML.
    expect(composeMail(`"<b>" (${url}), gracias`).html).toContain('&quot;&lt;b&gt;&quot; (<a href=')
    expect(composeMail(`(${url}), gracias`).html).toContain('b=2</a>), gracias')
  })

  it('no repite el nombre ni los datos con que cierra el mensaje', () => {
    expect(withoutClosing(mensaje, letterhead)).toMatch(/Saludos cordiales,$/)
    expect(withoutClosing(`${mensaje}\nOtorrinolaringología · +56 2 2345 6789\n`, letterhead)).toMatch(
      /cordiales,$/,
    )
    // En medio del mensaje, o junto a otras palabras, se queda.
    expect(withoutClosing('Dra. Ana Pérez\nle escribe', letterhead)).toBe('Dra. Ana Pérez\nle escribe')
    expect(withoutClosing('Atte. Dra. Ana Pérez', letterhead)).toBe('Atte. Dra. Ana Pérez')
  })

  it('lleva logo y datos en HTML, y lo mismo en texto', () => {
    const { text, html } = composeMail(mensaje, { letterhead, colors, logo })
    expect(text).toMatch(
      /Saludos cordiales,\nDra\. Ana Pérez\nOtorrinolaringología\nAv\. Ejemplo 123\n\+56 2 2345 6789 · consulta@ejemplo\.cl$/,
    )
    expect(html).toContain('src="cid:logo@sismed" width="80" height="60"')
    expect(html!.match(/Dra\. Ana Pérez/g)).toHaveLength(1)
    expect(composeMail(mensaje, { letterhead, colors }).html).not.toContain('<img')
  })

  it('escapa lo escrito y solo enlaza direcciones https', () => {
    const adjunto = { fileId: 'f', name: 'Video <1>', source: 'celular' as const, addedAt: '' }
    const { html, text } = composeMail('<script>alert(1)</script> & "hola"', { letterhead, colors }, [
      { ...adjunto, link: 'https://drive.ficticio/f?a=1&b=2' },
      { ...adjunto, link: 'javascript:alert(1)' },
    ])
    expect(html).not.toContain('<script>')
    expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt; &amp; &quot;hola&quot;')
    expect(html).toContain('<a href="https://drive.ficticio/f?a=1&amp;b=2">Video &lt;1&gt;</a>')
    expect(html).not.toContain('href="javascript')
    expect(text).toContain('\n\nAdjuntos:\n- Video <1>: https://drive.ficticio/f?a=1&b=2')
  })
})

describe('botón para opinar (#137)', () => {
  const review = { link: 'https://ejemplo.cl/opinar?a=1&b=2', color: '#123456' }

  it('va antes de la despedida, con y sin firma', () => {
    for (const firma of [{ letterhead, colors }, undefined]) {
      const { html, text } = composeMail(mensaje, firma, [], review)
      expect(html).toContain('<a href="https://ejemplo.cl/opinar?a=1&amp;b=2" style=')
      expect(html!.indexOf('Deje su opinión')).toBeGreaterThan(html!.indexOf('Adjunto su informe.'))
      expect(html!.indexOf('Deje su opinión')).toBeLessThan(html!.indexOf('Saludos cordiales'))
      expect(text).toContain(`informe.\n\nDeje su opinión: ${review.link}\n\nSaludos cordiales,\n`)
      expect(text.match(/Dra\. Ana Pérez/g)).toHaveLength(1)
    }
  })

  it('sin despedida, va al final del mensaje', () => {
    const { text, html } = composeMail('Adjunto su informe.', undefined, [], review)
    expect(text).toBe(`Adjunto su informe.\n\nDeje su opinión: ${review.link}`)
    expect(html).toContain('Adjunto su informe.<table')
  })
})
