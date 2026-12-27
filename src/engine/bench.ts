import { DAY_END, World, type Strategy } from './world'

export type Score = { filled: number; total: number; walksFilled: number; walksTotal: number; detour: number; wait: number }
export const STRATEGIES: Strategy[] = ['askAround', 'oneByOne', 'greedy', 'together']

const ordinaryStepFree = (r: { kind: string; stepFree: boolean; urgent?: boolean }) => r.kind === 'help' && r.stepFree && !r.urgent

/** Runs one whole simulated day. Every method gets the same students, timetables and requests. */
export function runDay(seed: number, strategy: Strategy, helperShare: number, requests: number): Score {
  const w = new World({ seed, strategy, helperShare, requests })
  // An injury can cancel a booking. Keep the same original demand for every strategy.
  const total = w.upcoming().length
  const walksTotal = w.upcoming().filter(ordinaryStepFree).length
  w.advance(DAY_END)
  const filled = w.requests.filter((r) => r.match)
  return {
    filled: filled.length,
    total,
    walksFilled: filled.filter(ordinaryStepFree).length,
    walksTotal,
    detour: filled.reduce((n, r) => n + r.match!.detour, 0),
    wait: filled.reduce((n, r) => n + (r.confirmedAt! - r.postedAt), 0),
  }
}

export const emptyScore = (): Score => ({ filled: 0, total: 0, walksFilled: 0, walksTotal: 0, detour: 0, wait: 0 })
export const addScores = (a: Score, b: Score): Score => ({
  filled: a.filled + b.filled, total: a.total + b.total,
  walksFilled: a.walksFilled + b.walksFilled, walksTotal: a.walksTotal + b.walksTotal,
  detour: a.detour + b.detour, wait: a.wait + b.wait,
})
