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
