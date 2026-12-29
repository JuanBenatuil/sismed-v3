import type { JSONContent } from '@tiptap/react'
import { MAX_INDENT, MAX_LIST_LEVEL, mergeRuns, type Block, type Run } from '../domain/reportDoc'

/**
 * Traduce entre el informe (bloques del dominio, ADR 0014) y el documento del editor (JSON de
 * ProseMirror). Nunca pasa por HTML: el editor recibe y entrega JSON.
 */

const MARK: Record<string, keyof Omit<Run, 'text'>> = { bold: 'b', italic: 'i', underline: 'u' }
const MARK_NAME = { b: 'bold', i: 'italic', u: 'underline' } as const

function runsToInline(runs: Run[]): JSONContent[] {
  return runs
    .filter((r) => r.text)
    .map((r) => {
      const marks = (['b', 'i', 'u'] as const).filter((m) => r[m]).map((m) => ({ type: MARK_NAME[m] }))
      return marks.length ? { type: 'text', text: r.text, marks } : { type: 'text', text: r.text }
    })
}

function inlineToRuns(content: JSONContent[] = []): Run[] {
  const runs: Run[] = []
  for (const node of content) {
    if (node.type !== 'text' || !node.text) continue
    const r: Run = { text: node.text.replace(/\n/g, ' ') }
    for (const m of node.marks ?? []) {
      const key = MARK[m.type]
      if (key) r[key] = true
    }
    runs.push(r)
  }
  return mergeRuns(runs)
}

const paragraph = (runs: Run[], indent = 0): JSONContent => {
  const content = runsToInline(runs)
  return {
    type: 'paragraph',
    ...(indent ? { attrs: { indent } } : {}),
    ...(content.length ? { content } : {}),
  }
}

/** Bloques → documento del editor (las listas planas con nivel pasan a listas anidadas). */
export function blocksToDoc(blocks: Block[]): JSONContent {
  const content: JSONContent[] = []
  let i = 0
  while (i < blocks.length) {
    const b = blocks[i]
    if (b.type === 'ul' || b.type === 'ol') {
      const [list, next] = buildList(blocks, i, 0)
      content.push(list)
      i = next
      continue
    }
    if (b.type === 'h') {
      const inline = runsToInline(b.runs)
      content.push({ type: 'heading', attrs: { level: 2 }, ...(inline.length ? { content: inline } : {}) })
    } else if (b.type === 'p') content.push(paragraph(b.runs, b.indent))
    i++
  }
  return { type: 'doc', content: content.length ? content : [{ type: 'paragraph' }] }
}

type ListBlock = Extract<Block, { type: 'ul' | 'ol' }>
const isList = (b: Block | undefined): b is ListBlock => b?.type === 'ul' || b?.type === 'ol'

/** Arma una lista desde `start` con los ítems de nivel `level` (y sus sublistas). */
function buildList(blocks: Block[], start: number, level: number): [JSONContent, number] {
  const first = blocks[start] as ListBlock
  const type = first.type
  const items: JSONContent[] = []
  let i = start
  while (i < blocks.length) {
    const b = blocks[i]
    if (!isList(b) || Math.min(b.level, level + 1) < level) break
    const lvl = Math.min(b.level, level + 1)
    if (lvl === level) {
      if (b.type !== type) break
      items.push({ type: 'listItem', content: [paragraph(b.runs)] })
      i++
    } else {
      // Sublista: cuelga del último ítem (o de uno vacío si la lista empieza más adentro).
      const [sub, next] = buildList(blocks, i, level + 1)
      if (!items.length) items.push({ type: 'listItem', content: [paragraph([])] })
      items[items.length - 1].content!.push(sub)
      i = next
    }
  }
  const from = type === 'ol' && first.start
  return [
    {
      type: type === 'ol' ? 'orderedList' : 'bulletList',
      ...(from ? { attrs: { start: from } } : {}),
      content: items,
    },
    i,
  ]
}

/** Documento del editor → bloques. */
export function docToBlocks(doc: JSONContent): Block[] {
  const blocks: Block[] = []
  const walk = (nodes: JSONContent[] = [], level: number, list?: 'ul' | 'ol') => {
    for (const node of nodes) {
      switch (node.type) {
        case 'heading':
          blocks.push({ type: 'h', runs: inlineToRuns(node.content) })
          break
        case 'paragraph':
          if (list)
            blocks.push({
              type: list,
              level: Math.min(level, MAX_LIST_LEVEL),
              runs: inlineToRuns(node.content),
            })
          else
            blocks.push({
              type: 'p',
              indent: Math.max(0, Math.min(MAX_INDENT, Number(node.attrs?.indent) || 0)),
              runs: inlineToRuns(node.content),
            })
          break
        case 'bulletList':
        case 'orderedList':
          for (const [n, item] of (node.content ?? []).entries()) {
            const [first, ...rest] = item.content ?? []
            const kind = node.type === 'orderedList' ? 'ol' : 'ul'
            const at = blocks.length
            if (first?.type === 'paragraph') walk([first], level + (list ? 1 : 0), kind)
            else
              blocks.push({ type: kind, level: Math.min(level + (list ? 1 : 0), MAX_LIST_LEVEL), runs: [] })
            const start = n === 0 && kind === 'ol' ? Number(node.attrs?.start) : 0
            if (start > 1) {
              const head = blocks[at]
              if (head?.type === 'ol') head.start = start
            }
            // Lo que sigue dentro del ítem (sublistas) va un nivel más adentro.
            walk(rest, level + (list ? 1 : 0), kind)
          }
          break
        default:
          walk(node.content, level, list)
      }
    }
  }
  walk(doc.content, 0)
  return blocks
}
