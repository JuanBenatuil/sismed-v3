import { formatRun } from '../domain/run'

/**
 * RUNs ficticios válidos para tests y fixtures. Nunca usar RUNs reales (AGENTS.md §5).
 * Determinista: misma semilla, mismos RUNs.
 */
export function fakeRuns(count: number, seed = 1): string[] {
  const out: string[] = []
  let x = seed
  for (let i = 0; i < count; i++) {
    x = (x * 1103515245 + 12345) % 2147483648
    out.push(formatRun(10_000_000 + (x % 15_000_000)))
  }
  return out
}
