import { expect, it } from 'vitest'
import { runDay, STRATEGIES } from './bench'

it('compares all four methods on the first default Proof day', () => {
  const scores = Object.fromEntries(STRATEGIES.map((s) => [s, runDay(1001, s, 0.1, 60)]))
  expect(scores).toEqual({
    askAround: { filled: 41, total: 60, detour: 117, wait: 340 },
    oneByOne: { filled: 45, total: 60, detour: 126, wait: 124 },
    greedy: { filled: 45, total: 60, detour: 109, wait: 13 },
    together: { filled: 45, total: 60, detour: 109, wait: 12 },
  })
  expect(scores.together.filled).toBeGreaterThanOrEqual(scores.greedy.filled)
}, 30_000)
