// @vitest-environment node
// (Blob de Node: el de jsdom no se puede clonar en IndexedDB)
import 'fake-indexeddb/auto'
import { syncStateContract } from '../../test/syncStateContract'
import { DexieSyncState } from './DexieSyncState'

let n = 0
syncStateContract('DexieSyncState', () => new DexieSyncState(`sync-test-${++n}`))
