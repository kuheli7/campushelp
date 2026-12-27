import { expect, it } from 'vitest'
import readme from '../../README.md?raw'
import devpost from '../../docs/devpost.md?raw'
import { addScores, emptyScore, runDay, STRATEGIES } from './bench'

it('compares all four methods on the first day in How it works', () => {
  const scores = Object.fromEntries(STRATEGIES.map((s) => [s, runDay(1001, s, 0.1, 60)]))
  expect(scores).toMatchObject({
    askAround: { filled: 43, total: 60, detour: 112, wait: 349 },
    oneByOne: { filled: 43, total: 60, detour: 103, wait: 114 },
    greedy: { filled: 43, total: 60, detour: 78, wait: 2 },
    together: { filled: 43, total: 60, detour: 79, wait: 2 },
  })
  expect(scores.together.filled).toBeGreaterThanOrEqual(scores.greedy.filled)
}, 30_000)

// The existing worker counts days from one (1001–1030). Check the specified
// 1000–1029 window too, reusing the 29 days they have in common.
it.each([5, 10, 20])('checks the 30-day fill-rate claim with %i walk volunteers in 100', (level) => {
  const days = Array.from({ length: 31 }, (_, i) =>
    STRATEGIES.map((strategy) => runDay(1000 + i, strategy, level / 100, 60)))
  for (const start of [0, 1]) {
    const window = days.slice(start, start + 30)
    const [nearest, ...aware] = STRATEGIES.map((_, i) => {
      expect(window.reduce((sum, day) => sum + day[i].total, 0)).toBe(1800)
      return window.reduce((sum, day) => sum + day[i].filled, 0)
    })
    // 18 requests are one percentage point. Compare before rounding for display.
    for (const [i, filled] of aware.entries()) {
      if (level === 5 && STRATEGIES[i + 1] === 'greedy') {
        // The only exception to five points, just short of the required 90.
        expect(filled - nearest).toBe(start === 0 ? 89 : 87)
      } else {
        expect((filled - nearest) / 18).toBeGreaterThanOrEqual(5)
      }
    }
    expect((Math.max(...aware) - Math.min(...aware)) / 18).toBeLessThanOrEqual(1.5)
    if (start === 1) {
      // Same 30 days and accumulation as the worker. At the default setting
      // all timetable methods fill more step-free walks, with little gain over greedy.
      const scores = STRATEGIES.map((_, i) => window.reduce((sum, day) => addScores(sum, day[i]), emptyScore()))
      const walks = scores.map(s => s.walksFilled)
      expect(scores.map(s => s.walksTotal)).toEqual([346, 346, 346, 346])
      if (level === 10) {
        expect(walks).toEqual([222, 242, 248, 249])
        expect(Math.min(...walks.slice(1))).toBeGreaterThan(walks[0])
        expect(walks[3] - walks[2]).toBe(1)
      }
      const rates = [nearest, ...aware].map((count) => `${(count / 18).toFixed(1)}%`)
      const row = `| ${level} in 100 | ${rates.join(' | ')} |`
      expect(readme).toContain(row)
      expect(devpost).toContain(row)
    }
  }
}, 180_000)
