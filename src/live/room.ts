import { fit, latestStart, rank, type Routes, type Schedule, type Trip } from './match'
import { timestamp, type Transport } from './transport'

export const LIFETIME = 2 * 60 * 60 * 1000
export const OFFER = 90_000
const HEARTBEAT = 10_000
const OFFLINE = 30_000
export const CODE = /^[A-HJ-NP-Z]{4}$/
export const NOBODY = 'Nobody in the room can make it in time.'

export type Person = { name: string; schedule?: Schedule; paused?: boolean; readyAt?: number; woman?: boolean }
export type Answer = { done: true; use?: 'Yes' | 'Maybe' | 'No'; comment?: string; share?: boolean }
type Signal = {
  accept?: number; decline?: number; cancel?: number
  askerHere?: number; helperHere?: number; askerArrived?: number; helperArrived?: number
}

export type Decision = {
  revision: number
  phase: 'waiting' | 'offered' | 'walking' | 'arrived' | 'unfilled' | 'cancelled'
  checked?: Record<string, true>
  passed?: Record<string, 'decline' | 'cancel'>
  lastCancel?: string
  helper?: string
  offeredAt?: number
  replyBy?: number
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
  heartbeatAt: number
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
    if (await db.insert(code, '', { ...setup, owner, createdAt: timestamp, heartbeatAt: timestamp })) return { code, owner }
  }
  throw new Error('Couldn’t find an unused code. Try again.')
}

// Fixed slots let Realtime Database cap room size without a client-maintained count.
// A conditional write settles two classmates trying the same free slot.
export async function join(db: Transport, code: string, room: Room, name: string, schedule?: Schedule, woman = false) {
  const person = schedule ? { name, schedule, readyAt: timestamp, paused: false, woman } : { name }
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
  return !d || d.phase === 'waiting' || d.phase === 'offered' || d.phase === 'walking'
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

function heartbeatAge(room: Room, now: number) {
  return now - (room.heartbeatAt ?? room.createdAt)
}

export function matchingPaused(room: Room, now: number) {
  return heartbeatAge(room, now) > OFFLINE
}

export function offerDeadline(d: Decision) {
  return d.replyBy ?? d.offeredAt! + OFFER
}

// Only the organiser can resume matching. Recheck the actual trip and class
// times in the same patch that removes the banner. Only the reply clock pauses.
export function organiserChanges(room: Room, now: number) {
  const age = heartbeatAge(room, now)
  const changes = decideWalks(room, now, Math.max(0, age - OFFLINE))
  return age >= HEARTBEAT ? { ...changes, heartbeatAt: timestamp } : changes
}

// Each helper has a separate set of signals. Only count taps from this match,
// and only after the preceding step, even if several arrive in one snapshot.
export function confirmations(r: Walk) {
  const d = r.decision
  const s = d?.helper ? r.signals?.[d.helper] : undefined
  const accepted = d?.matchedAt && s?.accept
  const after = (t?: number, start?: number) => t && start && t >= start ? t : undefined
  const askerHere = after(s?.askerHere, accepted)
  const helperHere = after(s?.helperHere, accepted)
  const metAt = askerHere && helperHere ? Math.max(askerHere, helperHere) : undefined
  const askerArrived = after(s?.askerArrived, metAt)
  const helperArrived = after(s?.helperArrived, metAt)
  const arrivedAt = askerArrived && helperArrived ? Math.max(askerArrived, helperArrived) : undefined
  return { askerHere, helperHere, metAt, askerArrived, helperArrived, arrivedAt }
}

export function completed(r: Walk) {
  return r.decision?.phase === 'arrived' && !!confirmations(r).arrivedAt
}

function eligibleSchedule(r: Walk, person?: Person) {
  return r.womenOnly && person?.woman !== true ? undefined : person?.schedule
}

// Only the organiser writes decisions. Everyone else writes to a separate leaf, scoped
// to that helper's offer. A delayed tap from an old offer cannot accept its replacement.
export function decisions(room: Room, now: number) {
  return matchingPaused(room, now) ? {} : decideWalks(room, now, 0)
}

function decideWalks(room: Room, now: number, held: number) {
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
    const { metAt, arrivedAt } = confirmations(r)
    if (d?.phase === 'walking' && arrivedAt && arrivedAt <= (r.withdrawn ?? Infinity) && arrivedAt <= (signal?.cancel ?? Infinity)) {
      changes[path] = { ...d, revision, phase: 'arrived', arrivedAt, metAt }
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
        const replyBy = offerDeadline(d) + held
        const schedule = eligibleSchedule(r, room.people?.[helper])
        const candidate = schedule && !paused(room, helper) && fit(room.routes, r, helper, schedule, now)
        if (signal?.decline) passed[helper] = 'decline'
        else if (signal?.accept && signal.accept >= d.offeredAt! && signal.accept < replyBy && candidate) {
          changes[path] = { ...d, ...candidate, revision, replyBy, phase: 'walking', matchedAt: d.matchedAt ?? now }
          continue
        } else if (now >= replyBy) passed[helper] = 'decline'
        else if (candidate) {
          if (held) changes[path] = { ...d, ...candidate, revision, replyBy }
          continue
        }
      }
    }

    const available: Record<string, Schedule> = {}
    const checked = { ...d?.checked }
    for (const [key, person] of Object.entries(room.people ?? {})) {
      const schedule = eligibleSchedule(r, person)
      if (!schedule || key === r.asker || paused(room, key) || busy.has(key) || passed[key]) continue
      available[key] = schedule
      checked[key] = true
    }
    const best = rank(room.routes, r, available, now)[0]
    const phase = best ? 'offered' : now > latestStart(room.routes, r) ? 'unfilled' : 'waiting'
    if (phase === 'waiting' && d?.phase === 'waiting' && Object.keys(checked).length === Object.keys(d.checked ?? {}).length) continue
    const result: Decision = { phase, revision }
    if (Object.keys(checked).length) result.checked = checked
    if (Object.keys(passed).length) result.passed = passed
    if (lastCancel) result.lastCancel = lastCancel
    if (d?.matchedAt) result.matchedAt = d.matchedAt
    if (best) {
      busy.add(best.helper)
      Object.assign(result, best, { offeredAt: now, replyBy: now + OFFER })
    }
    changes[path] = result
  }
  return changes
}
