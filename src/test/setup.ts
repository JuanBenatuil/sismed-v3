import '@testing-library/jest-dom/vitest'
import { cleanup } from '@testing-library/react'
import { afterEach } from 'vitest'

// URLs de objetos falsas para mostrar fotos guardadas (la de Vitest no lee Blobs de jsdom).
let n = 0
URL.createObjectURL = () => `blob:test/${++n}`
URL.revokeObjectURL = () => {}

afterEach(() => {
  cleanup()
  globalThis.localStorage?.clear()
})

// jsdom no mide nada; el editor del informe (ProseMirror) pide estas medidas al mover el cursor.
if (typeof Range !== 'undefined') {
  const emptyRects = () => Object.assign([], { item: () => null }) as unknown as DOMRectList
  Range.prototype.getClientRects = emptyRects
  Range.prototype.getBoundingClientRect = () => new DOMRect(0, 0, 0, 0)
  Element.prototype.getClientRects ??= emptyRects
  document.elementFromPoint ??= () => null
}
