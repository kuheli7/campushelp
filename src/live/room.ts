import { fit, rank, type Routes, type Schedule, type Trip } from './match'
import { timestamp, type Transport } from './transport'

export const LIFETIME = 2 * 60 * 60 * 1000
export const OFFER = 90_000
export const CODE = /^[A-HJ-NP-Z]{4}$/
export const NOBODY = 'Nobody in the room can make it in time.'

export type Person = { name: string; schedule?: Schedule; paused?: boolean; readyAt?: number }
export type Answer = { done: true; use?: 'Yes' | 'Maybe' | 'No'; comment?: string }
type Signal = {
  accept?: number; decline?: number; cancel?: number
  askerHere?: number; helperHere?: number; askerArrived?: number; helperArrived?: number
}

export type Decision = {
  revision: number
  phase: 'offered' | 'walking' | 'arrived' | 'unfilled' | 'cancelled'
  checked?: Record<string, true>
  passed?: Record<string, 'decline' | 'cancel' | 'late'>
  lastCancel?: string
  helper?: string
  offeredAt?: number
  meetAt?: number
  extra?: number
  matchedAt?: number
  metAt?: number
  arrivedAt?: number
}
export type Walk = Trip & {
  asker: string
  postedAt: number
  withdrawn?: number
  decision?: Decision
  signals?: Record<string, Signal>
  answers?: { helper?: Answer; asker?: Answer }
}
export type Room = {
  name: string
  createdAt: number
  owner: string
  places: Record<string, string>
  routes: Routes
  people?: Record<string, Person>
  requests?: Record<string, Walk>
}

export function randomId(length = 16) {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ'
  return Array.from(crypto.getRandomValues(new Uint8Array(length)), n => alphabet[n % alphabet.length]).join('')
}

export async function createRoom(db: Transport, setup: Pick<Room, 'name' | 'places' | 'routes'>) {
  const owner = randomId()
  for (let i = 0; i < 8; i++) {
    const code = randomId(4)
    if (await db.insert(code, '', { ...setup, owner, createdAt: timestamp })) return { code, owner }
  }
  throw new Error('Couldn’t find an unused code. Try again.')
}

// Fixed slots let Realtime Database cap room size without a client-maintained count.
// A conditional write settles two classmates trying the same free slot.
export async function join(db: Transport, code: string, room: Room, name: string, schedule?: Schedule) {
  const person = schedule ? { name, schedule, readyAt: timestamp, paused: false } : { name }
  for (let i = 0; i < 30; i++) {
    const id = 'p' + i
    if (!room.people?.[id] && await db.insert(code, 'people/' + id, person)) return id
  }
  throw new Error('This room already has 30 people.')
}

export function requests(room: Room) {
  return Object.entries(room.requests ?? {}).sort(([a, x], [b, y]) => x.postedAt - y.postedAt || a.localeCompare(b))
}

export function active(d?: Decision) {
  return !d || d.phase === 'offered' || d.phase === 'walking'
}

export function paused(room: Room, id: string) {
  const person = room.people?.[id]
  if (!person?.schedule || person.paused) return true
  // After a walk their old location is stale. Ask for it again before the next offer.
  return Object.values(room.requests ?? {}).some(r => {
    const d = r.decision
    return d?.helper === id && (d.arrivedAt ?? 0) > (person.readyAt ?? 0)
  })
}

export function declined(d?: Decision) {
  return Object.values(d?.passed ?? {}).filter(reason => reason === 'decline').length
}

// Only the organiser writes decisions. Everyone else writes to a separate leaf, scoped
// to that helper's offer. A delayed tap from an old offer cannot accept its replacement.
export function decisions(room: Room, now: number): Record<string, Decision> {
  const changes: Record<string, Decision> = {}
  const walks = requests(room)
  const busy = new Set(walks.flatMap(([, r]) => active(r.decision) && r.decision?.helper ? [r.decision.helper] : []))
  for (const [id, r] of walks) {
    const d = r.decision
    if (!active(d)) continue
    const path = `requests/${id}/decision`
    const revision = (d?.revision ?? 0) + 1
    const helper = d?.helper
    const signal = helper ? r.signals?.[helper] : undefined
    const metAt = signal?.askerHere && signal.helperHere ? Math.max(signal.askerHere, signal.helperHere) : d?.metAt
    const arrived = Math.min(signal?.askerArrived ?? Infinity, signal?.helperArrived ?? Infinity)
    if (d?.phase === 'walking' && Number.isFinite(arrived) && arrived <= (r.withdrawn ?? Infinity) && arrived <= (signal?.cancel ?? Infinity)) {
      changes[path] = { ...d, revision, phase: 'arrived', arrivedAt: arrived, ...(metAt && { metAt }) }
      continue
    }
    if (r.withdrawn) {
      changes[path] = { ...d, revision, phase: 'cancelled' }
      continue
    }

    const passed = { ...d?.passed }
    let lastCancel = d?.lastCancel
    if (helper && d) {
      if (d.phase === 'walking') {
        if (!signal?.cancel) {
          if (metAt && !d.metAt) changes[path] = { ...d, revision, metAt }
          continue
        }
        passed[helper] = 'cancel'
        lastCancel = helper
      } else {
        const until = d.offeredAt! + OFFER
        const s = room.people?.[helper]?.schedule
        const candidate = s && fit(room.routes, r, helper, s, now)
        if (signal?.decline || paused(room, helper)) passed[helper] = 'decline'
        else if (signal?.accept && signal.accept < until && candidate) {
          changes[path] = { ...d, ...candidate, revision, phase: 'walking', matchedAt: d.matchedAt ?? now }
          continue
        } else if (now >= until) passed[helper] = 'decline'
        else if (!candidate) passed[helper] = 'late'
        else continue
      }
    }

    const available: Record<string, Schedule> = {}
    const checked = { ...d?.checked }
    for (const [key, person] of Object.entries(room.people ?? {})) {
      if (!person.schedule || key === r.asker || paused(room, key) || busy.has(key) || passed[key]) continue
      available[key] = person.schedule
      checked[key] = true
    }
    const best = rank(room.routes, r, available, now)[0]
    const result: Decision = { phase: best ? 'offered' : 'unfilled', revision }
    if (Object.keys(checked).length) result.checked = checked
    if (Object.keys(passed).length) result.passed = passed
    if (lastCancel) result.lastCancel = lastCancel
    if (d?.matchedAt) result.matchedAt = d.matchedAt
    if (metAt) result.metAt = metAt
    if (best) {
      busy.add(best.helper)
      Object.assign(result, best, { offeredAt: now })
    }
    changes[path] = result
  }
  return changes
}
