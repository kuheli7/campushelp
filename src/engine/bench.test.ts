import { expect, it } from 'vitest'
import { runDay, STRATEGIES } from './bench'

it('compares all four methods on the first default Proof day', () => {
  const scores = Object.fromEntries(STRATEGIES.map((s) => [s, runDay(1001, s, 0.1, 60)]))
  expect(scores).toEqual({
    askAround: { filled: 43, total: 60, detour: 112, wait: 349 },
    oneByOne: { filled: 43, total: 60, detour: 103, wait: 114 },
    greedy: { filled: 43, total: 60, detour: 78, wait: 2 },
    together: { filled: 43, total: 60, detour: 79, wait: 2 },
  })
  expect(scores.together.filled).toBeGreaterThanOrEqual(scores.greedy.filled)
}, 30_000)
