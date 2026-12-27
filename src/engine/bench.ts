import { DAY_END, World, type Strategy } from './world'

export type Score = { filled: number; total: number; detour: number; wait: number }
export const STRATEGIES: Strategy[] = ['askAround', 'oneByOne', 'greedy', 'together']

/** Runs one whole simulated day. Every method gets the same students, timetables and requests. */
export function runDay(seed: number, strategy: Strategy, helperShare: number, requests: number): Score {
  const w = new World({ seed, strategy, helperShare, requests })
  // An injury can cancel a booking. Keep the same original demand for every strategy.
  const total = w.upcoming().length
  w.advance(DAY_END)
  const filled = w.requests.filter((r) => r.match)
  return {
    filled: filled.length,
    total,
    detour: filled.reduce((n, r) => n + r.match!.detour, 0),
    wait: filled.reduce((n, r) => n + (r.confirmedAt! - r.postedAt), 0),
  }
}

export const emptyScore = (): Score => ({ filled: 0, total: 0, detour: 0, wait: 0 })
export const addScores = (a: Score, b: Score): Score => ({ filled: a.filled + b.filled, total: a.total + b.total, detour: a.detour + b.detour, wait: a.wait + b.wait })
