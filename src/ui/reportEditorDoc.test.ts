import { describe, expect, it } from 'vitest'
import { parseReport, serializeReport } from '../domain/reportDoc'
import { blocksToDoc, docToBlocks } from './reportEditorDoc'

describe('reportEditorDoc', () => {
  it('el informe pasa al editor y vuelve igual (listas anidadas, sangría, formato)', () => {
    const text = [
      '## Conclusión',
      '**Nariz:** permeable, *leve* ++desviación++.',
      '\t\tCon sangría.',
      '',
      '1. Uno',
      '\t- Uno a',
      '\t- Uno b',
      '\t\t1. Más adentro',
      '2. Dos',
      '- Otra lista',
    ].join('\n')
    expect(serializeReport(docToBlocks(blocksToDoc(parseReport(text))))).toBe(text)
  })

  it('arma listas anidadas como las espera el editor', () => {
    const doc = blocksToDoc(parseReport('- a\n\t- b'))
    expect(doc.content![0]).toEqual({
      type: 'bulletList',
      content: [
        {
          type: 'listItem',
          content: [
            { type: 'paragraph', content: [{ type: 'text', text: 'a' }] },
            {
              type: 'bulletList',
              content: [
                {
                  type: 'listItem',
                  content: [{ type: 'paragraph', content: [{ type: 'text', text: 'b' }] }],
                },
              ],
            },
          ],
        },
      ],
    })
  })

  it('ignora marcas y nodos que el informe no admite', () => {
    const blocks = docToBlocks({
      type: 'doc',
      content: [
        {
          type: 'paragraph',
          content: [
            { type: 'text', text: 'x', marks: [{ type: 'link', attrs: { href: 'javascript:alert(1)' } }] },
          ],
        },
        { type: 'image', attrs: { src: 'x' } },
      ],
    })
    expect(blocks).toEqual([{ type: 'p', indent: 0, runs: [{ text: 'x' }] }])
  })
})

it('conserva el número con que parte una lista', () => {
  const blocks = parseReport('1. Uno\nUna aclaración.\n2. Dos')
  expect(docToBlocks(blocksToDoc(blocks))).toEqual(blocks)
})
