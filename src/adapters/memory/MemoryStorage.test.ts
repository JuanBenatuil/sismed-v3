import { storageContract } from '../../test/storageContract'
import { MemoryStorage } from './MemoryStorage'

storageContract('MemoryStorage', () => new MemoryStorage())
