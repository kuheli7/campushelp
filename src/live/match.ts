// Times are instants in milliseconds. Distances are the organiser's symmetric walking minutes.
export const MINUTE = 60_000
export const BUFFER = 3
export type Routes = Record<string, { walk: number; stepFree?: number }>
export type Trip = { from: string; to: string; deadline: number; stepFree: boolean }
export type Schedule = { here: string; next: string; starts: number }
export type Fit = { helper: string; meetAt: number; extra: number }

export function pair(a: string, b: string) {
  return a < b ? a + b : b + a
}

export function minutes(routes: Routes, a: string, b: string, stepFree = false) {
  if (a === b) return 0
  const leg = routes[pair(a, b)]
  return (stepFree ? leg?.stepFree : undefined) ?? leg?.walk ?? Infinity
}

export function impossible(routes: Routes, trip: Trip, now: number): string | null {
  if (trip.from === trip.to) return 'Pick two different places.'
  if (trip.deadline <= now) return 'That deadline has already passed. Pick a later time.'
  const walk = minutes(routes, trip.from, trip.to, trip.stepFree)
  if (!Number.isFinite(walk)) return 'There is no walking time for this route.'
  if (now + (walk + BUFFER) * MINUTE > trip.deadline)
    return `That’s too soon. Allow ${walk} min to walk and ${BUFFER} min to spare.`
  return null
}

export function fit(routes: Routes, trip: Trip, helper: string, s: Schedule, now: number): Fit | null {
  const reach = minutes(routes, s.here, trip.from)
  const together = minutes(routes, trip.from, trip.to, trip.stepFree)
  const onward = minutes(routes, trip.to, s.next)
  const direct = minutes(routes, s.here, s.next)
  const meetAt = now + reach * MINUTE
  const arrival = meetAt + together * MINUTE
  if (arrival + BUFFER * MINUTE > trip.deadline || arrival + onward * MINUTE > s.starts) return null
  const extra = reach + together + onward - direct
  return Number.isFinite(extra) ? { helper, meetAt, extra: Math.max(0, extra) } : null
}

export function rank(routes: Routes, trip: Trip, available: Record<string, Schedule>, now: number) {
  return Object.entries(available)
    .map(([id, s]) => fit(routes, trip, id, s, now))
    .filter((f): f is Fit => f !== null)
    .sort((a, b) => a.extra - b.extra || a.meetAt - b.meetAt || a.helper.localeCompare(b.helper))
}
