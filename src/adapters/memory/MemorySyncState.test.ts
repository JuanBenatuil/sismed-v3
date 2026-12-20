import { syncStateContract } from '../../test/syncStateContract'
import { MemorySyncState } from './MemorySyncState'

syncStateContract('MemorySyncState', () => new MemorySyncState())
