import { MEETING_PLACES, type PlaceId, type Routes } from './campus'
import { seatAt } from './people'
import type { Busy, Match, Person, Request } from './types'

type Fit = { origin: PlaceId; prevEnd: number; prevLabel: string; next: PlaceId; nextLabel: string; nextStart: number; detour: number }
type Slot = { from: PlaceId; to: PlaceId; start: number; end: number }
type FitOptions = { stepFree: boolean; assisted: boolean }

/** The same break plan drives both the moving students and the cost of a new booking. */
export function gapPlan(p: Person, prev: Pick<Busy, 'end' | 'endPlace' | 'kind'>, next: Pick<Busy, 'start' | 'place'>, routes: Routes) {
  const own = { stepFree: p.stepFree }
  const seat = seatAt(p, prev.end)
  const direct = routes.minutes(prev.endPlace, next.place, own)
  const toSeat = routes.minutes(prev.endPlace, seat, own)
  const onward = routes.minutes(seat, next.place, own)
  // After helping, stay nearby unless there's a long break.
  const gap = next.start - prev.end
  const viaSeat = (prev.kind !== 'job' || gap > 45) && toSeat + onward <= gap
  return { seat, toSeat, onward, direct, viaSeat, minutes: viaSeat ? toSeat + onward : direct }
}

/** Can this person be at `from` at `start`, finish at `to` by `end`, and still make their next commitment? */
export function fits(p: Person, slot: Slot, now: number, routes: Routes, opts: FitOptions): Fit | null {
  const { from, to, start, end } = slot
  let prev: Busy | null = null
  let next: Busy | null = null
  for (const b of p.busy) {
    if (b.end <= start) prev = b
    else if (b.start >= end) { next = b; break }
    else return null
  }
  if (!prev || !next) return null
  const before = gapPlan(p, prev, { start, place: from }, routes)
  const origin = before.viaSeat ? before.seat : prev.endPlace
  if (start - (before.viaSeat ? before.onward : before.direct) < Math.max(now, prev.end)) return null
  const after = gapPlan(p, { kind: 'job', end, endPlace: to }, next, routes)
  if (end + after.minutes > next.start) return null
  const usual = gapPlan(p, prev, next, routes)
  // A new plan cannot undo a walk already taken during this break.
  if (now > prev.end && before.viaSeat !== usual.viaSeat && usual.toSeat > 0) return null
  // Reopening a shortcut can shorten the route without changing a booked walk's duration.
  const together = from === to ? 0 : end - start
  if (together && routes.minutes(from, to, opts) > together) return null
  const detour = before.minutes + together + after.minutes - usual.minutes
  return Number.isFinite(detour) ? { origin, prevEnd: prev.end, prevLabel: prev.label, next: next.place, nextLabel: next.label, nextStart: next.start, detour } : null
}

/** Would this person be willing at all? Timetables are checked separately. */
export function willing(p: Person, r: Request): boolean {
  if (p.id === r.requesterId || r.excluded.includes(p.id) || (r.womenOnly && p.gender !== 'woman')) return false
  return r.kind === 'help' ? p.helps : p.teaches.includes(r.topicId!)
}
/** Ordinary requests need the player's reply. Injuries go immediately to the fastest available helper. */
export const canOffer = (p: Person, r: Request) => (!p.you || !!(p.onCall && r.urgent)) && willing(p, r)

const URGENT_EXTRA = 10 // when someone is hurt, volunteers go this many minutes further
export const reach = (p: Person, r: Request) => p.maxDetour + (r.urgent ? URGENT_EXTRA : 0)

export type Option = Omit<Match, 'considered' | 'feasible'> & { cost: number }

type AskerSlot = Slot & { detour: number }
type Schedule = Pick<Request, 'kind' | 'from' | 'to' | 'deadline' | 'stepFree' | 'duration' | 'urgent' | 'startAt'>

export const ARRIVAL_BUFFER = 3
export const COACHING_MINUTES = 30

/** "Be there by" includes time to get inside. Coaching ends at "finish by" and injuries go straight away. */
export function finishBy(r: Pick<Request, 'kind' | 'urgent' | 'deadline'>) {
  return r.deadline - (r.kind === 'help' && !r.urgent ? ARRIVAL_BUFFER : 0)
}

/** Every slot that works for the person asking, soonest first. Worked out once, then compared with each helper. */
export function askerSlots(requester: Person, r: Schedule, now: number, routes: Routes): AskerSlot[] {
  const assisted = r.kind === 'help'
  const out: AskerSlot[] = []
  const spots: [PlaceId, PlaceId][] = assisted ? [[r.from, r.to]] : MEETING_PLACES.map((m) => [m, m])
  for (const [from, to] of spots) {
    const length = assisted ? routes.minutes(from, to, { stepFree: r.stepFree, assisted }) : r.duration
    if (!Number.isFinite(length)) continue
    const last = Math.min(finishBy(r) - length, r.startAt ?? Infinity)
    for (let start = Math.max(now + 1, r.startAt ?? 0); start <= last; start++) {
      const slot = { from, to, start, end: start + length }
      const asker = fits(requester, slot, now, routes, { stepFree: r.stepFree, assisted })
      if (asker) out.push({ ...slot, detour: assisted ? 0 : asker.detour })
    }
  }
  return out.sort((a, b) => a.start - b.start)
}

const WAITING = 0.05 // cost of each minute before the meeting
const WAITING_HURT = 20_000 // when someone is hurt, one minute sooner beats any detour

/** The best slot for one pair, or null when their days don't line up. */
export function bestOption(p: Person, slots: AskerSlot[], r: Request, now: number, routes: Routes): Option | null {
  let best: Option | null = null
  for (const slot of slots) {
    const waiting = (r.urgent ? WAITING_HURT : WAITING) * (slot.start - now)
    // Ordinary slots can save walking by replacing a trip during a break.
    if (r.urgent && best && slot.start > best.start) break
    const helper = fits(p, slot, now, routes, { stepFree: r.stepFree, assisted: r.kind === 'help' })
    if (!helper || helper.detour > reach(p, r)) continue
    const cost = helper.detour + slot.detour + waiting
    if (!best || cost < best.cost - 1e-9) best = { helperId: p.id, start: slot.start, end: slot.end, place: slot.from, to: slot.to, cost, ...helper }
  }
  return best
}

const NO_MATCH = 10_000
const NO_MATCH_HURT = 5_000_000 // urgent requests are filled before anything else
const unfilledCost = (r: Request) => r.urgent ? NO_MATCH_HURT : NO_MATCH
const IMPOSSIBLE = 1_000_000_000

/**
 * Minimum-cost assignment (Hungarian algorithm). Leaving a request unfilled costs far more than any
 * detour, so it fills as many requests as possible first and only then shortens detours.
 * cost[r][c] is null when the pair is impossible, and unfilled[r] is the cost of leaving r waiting. Returns the column for each row, or -1.
 */
export function assign(cost: (number | null)[][], unfilled?: number[]): number[] {
  const n = cost.length
  if (!n) return []
  const cols = cost[0].length
  const m = cols + n // one spare "nobody" column per request
  const at = (i: number, j: number) => (j < cols ? (cost[i][j] ?? IMPOSSIBLE) : (unfilled?.[i] ?? NO_MATCH))
  const u = new Array<number>(n + 1).fill(0)
  const v = new Array<number>(m + 1).fill(0)
  const row = new Array<number>(m + 1).fill(0)
  const way = new Array<number>(m + 1).fill(0)
  for (let i = 1; i <= n; i++) {
    row[0] = i
    let j0 = 0
    const min = new Array<number>(m + 1).fill(Infinity)
    const used = new Array<boolean>(m + 1).fill(false)
    do {
      used[j0] = true
      const i0 = row[j0]
      let delta = Infinity
      let j1 = 0
      for (let j = 1; j <= m; j++) {
        if (used[j]) continue
        const cur = at(i0 - 1, j - 1) - u[i0] - v[j]
        if (cur < min[j]) { min[j] = cur; way[j] = j0 }
        if (min[j] < delta) { delta = min[j]; j1 = j }
      }
      for (let j = 0; j <= m; j++) {
        if (used[j]) { u[row[j]] += delta; v[j] -= delta } else min[j] -= delta
      }
      j0 = j1
    } while (row[j0] !== 0)
    do {
      const j1 = way[j0]
      row[j0] = row[j1]
      j0 = j1
    } while (j0)
  }
  const out = new Array<number>(n).fill(-1)
  for (let j = 1; j <= cols; j++) if (row[j]) out[row[j] - 1] = j - 1
  return out
}

export type Pairing = { request: Request; match: Match }

export function toMatch(o: Option, considered: number[], feasible: number[]): Match {
  const { cost: _cost, ...rest } = o
  return { ...rest, considered, feasible }
}

function optionsFor(r: Request, people: Person[], now: number, routes: Routes) {
  const able = people.filter((p) => canOffer(p, r))
  const options = new Map<number, Option>()
  const slots = able.length ? askerSlots(people[r.requesterId], r, now, routes) : []
  for (const p of able) {
    const o = bestOption(p, slots, r, now, routes)
    if (o) options.set(p.id, o)
  }
  return { r, considered: able.map((p) => p.id), options }
}

/** Urgent requests first, and one request per student per round, so one round can never double-book the person asking. */
function oneEach(open: Request[]): Request[] {
  const seen = new Set<number>()
  return [...open].sort((a, b) => Number(!!b.urgent) - Number(!!a.urgent)).filter((r) => !seen.has(r.requesterId) && seen.add(r.requesterId))
}

/** Minimum-cost assignment for this round of open requests. */
export function matchTogether(open: Request[], people: Person[], now: number, routes: Routes): Pairing[] {
  const asking = new Set(open.map((r) => r.requesterId))
  const rows = oneEach(open).map((r) => optionsFor(r, people, now, routes))
  const ids = [...new Set(rows.flatMap((x) => [...x.options.keys()]))].filter((id) => !asking.has(id))
  if (!ids.length) return []
  const picks = assign(rows.map((x) => ids.map((id) => x.options.get(id)?.cost ?? null)), rows.map((x) => unfilledCost(x.r)))
  return rows.flatMap((x, i) => {
    const o = picks[i] >= 0 ? x.options.get(ids[picks[i]]) : undefined
    return o ? [{ request: x.r, match: toMatch(o, x.considered, [...x.options.keys()]) }] : []
  })
}

/** Both greedy methods reserve one helper at a time, in the same urgent-first request order. */
export function matchOneByOne(open: Request[], people: Person[], now: number, routes: Routes, rule: 'nearest' | 'cost' = 'nearest'): Pairing[] {
  const walk = (o: Option) => routes.minutes(o.origin, o.place, { stepFree: people[o.helperId].stepFree })
  const taken = new Set(open.map((r) => r.requesterId))
  const out: Pairing[] = []
  for (const r of oneEach(open)) {
    const { options, considered } = optionsFor(r, people, now, routes)
    const best = [...options.values()]
      .filter((o) => !taken.has(o.helperId) && (rule === 'nearest' || o.cost < unfilledCost(r)))
      .sort((a, b) => {
        if (rule === 'cost') return a.cost - b.cost || a.helperId - b.helperId
        return (r.urgent ? a.start - b.start : 0) || walk(a) - walk(b) || a.helperId - b.helperId
      })[0]
    if (!best) continue
    taken.add(best.helperId)
    out.push({ request: r, match: toMatch(best, considered, [...options.keys()]) })
  }
  return out
}
