import { expect, it } from 'vitest'
import { runDay, STRATEGIES } from './bench'

it('compares all four methods on the first default Proof day', () => {
  const scores = Object.fromEntries(STRATEGIES.map((s) => [s, runDay(1001, s, 0.1, 60)]))
  expect(scores).toEqual({
    askAround: { filled: 42, total: 60, detour: 122, wait: 343 },
    oneByOne: { filled: 45, total: 60, detour: 125, wait: 124 },
    greedy: { filled: 45, total: 60, detour: 107, wait: 13 },
    together: { filled: 45, total: 60, detour: 107, wait: 12 },
  })
  expect(scores.together.filled).toBeGreaterThanOrEqual(scores.greedy.filled)
}, 30_000)
