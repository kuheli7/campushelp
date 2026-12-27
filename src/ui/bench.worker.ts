import { addScores, emptyScore, runDay, STRATEGIES, type Score } from '../engine/bench'
import type { Strategy } from '../engine/world'

export type BenchUpdate = { day: number; days: number; scores: Record<Strategy, Score> }

/** Runs in the background so the campus keeps moving while the days are simulated. */
self.onmessage = (e: MessageEvent<{ helperShare: number; days: number; requests: number }>) => {
  const { helperShare, days, requests } = e.data
  const scores = Object.fromEntries(STRATEGIES.map((s) => [s, emptyScore()])) as Record<Strategy, Score>
  for (let day = 1; day <= days; day++) {
    for (const s of STRATEGIES) scores[s] = addScores(scores[s], runDay(1000 + day, s, helperShare, requests))
    self.postMessage({ day, days, scores } satisfies BenchUpdate)
  }
}
