import { useSyncExternalStore } from 'react'
import type { ClosureId, PlaceId } from '../engine/campus'
import { clock } from '../engine/parse'
import { displayName } from '../engine/people'
import type { Request } from '../engine/types'
import { DAY_END, World, type NewRequest } from '../engine/world'

const START = 10 * 60 + 15 // Meera is in the library, with class at 11:00
const SEED = 2031 // which simulated day the app opens on
const RATE = { normal: 0.4, fast: 4 } // campus minutes per second
const READING = 0.25 // while a request waits for your answer, time slows down so you can read it
const STILL_LOOKING = 'No one else is free yet. We’re still looking.'
export const TABS = ['Ask', 'Help', 'Campus', 'How it works'] as const
export type Tab = (typeof TABS)[number]
export const SEARCH_MS = 2000
export type Thanks = { requestId: number; helper: string; text: string }
export type Preview = { from: PlaceId; to: PlaceId; stepFree: boolean }
export type Edits = Partial<{ from: PlaceId; to: PlaceId; by: number; topicId: string; womenOnly: boolean }>
type Draft = { text: string; edits: Edits; walkDraft?: { text: string; edits: Edits } }

const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches

/** Holds the running simulation. The map reads `world` every frame; React re-renders only when something it shows changes. */
class Store {
  world = new World({ seed: SEED, startAt: START, withVolunteer: true })
  tab: Tab = 'Ask'
  place: PlaceId | null = null // the place being looked at up close
  justHelped: number | null = null // the request Dev has just finished
  helpNotice = ''
  private jobId: number | null = null
  private offered: Request | null = null // the last request put to Dev, until it is answered
  playing = false
  hasPlayed = false
  composing = false
  draft: Draft = { text: '', edits: {} }
  speed: keyof typeof RATE = 'normal'
  view: '3d' | 'flat' = '3d'
  wide = false // show the whole campus instead of following the match
  inset = { left: 0, bottom: 0, top: 0 } // how much of the map the panel or sheet covers, in pixels
  free = false // the person is moving the camera themselves
  focusId: number | null = null
  watchId: number | null = null // somebody else's request, picked in the Campus tab
  preview: Preview | null = null
  search: { id: number; at: number; able: number[]; feasible: number[] } | null = null
  notice = '' // about a path
  takeover: { id: number; helperId: number; text: string } | null = null // about one request
  thanks: Thanks[] = []
  version = 0
  day = 0 // goes up on restart, so half-written requests are cleared too
  private listeners = new Set<() => void>()
  private shown = ''

  subscribe = (fn: () => void) => { this.listeners.add(fn); return () => { this.listeners.delete(fn) } }
  snapshot = () => this.version
  emit() { this.version++; for (const l of this.listeners) l() }

  helping() { return this.tab === 'Help' }
  /** The request the map and panel are about. On the Help side that is Dev's own job, or the one being offered. */
  focused(): Request | undefined {
    if (this.helping()) return this.world.job() ?? this.world.offer?.request
    if (this.tab === 'Campus' && this.watchId !== null) return this.world.requests.find((r) => r.id === this.watchId)
    return this.requested()
  }
  private requested() { return this.focusId === null ? undefined : this.world.requests.find((r) => r.id === this.focusId) }
  running() { return this.playing && this.world.now < DAY_END }
  /** Halfway through the search the volunteers who can't make it drop out. */
  narrowed() { return !!this.search && performance.now() - this.search.at > SEARCH_MS / 2 - 30 }
  searching() { return !!this.search && performance.now() - this.search.at < SEARCH_MS }

  /** Called by the map on every frame. The panel shows whole minutes, so it only needs to hear about those. */
  frame(seconds: number) {
    if (this.running() && !this.searching()) {
      this.world.advance(seconds * RATE[this.speed] * (this.helping() && this.world.offer ? READING : 1))
      this.watchJob()
    }
    const shown = `${Math.floor(this.world.now)}|${this.world.requests.map((r) => r.status[0]).join('')}|${this.world.offer?.request.id}`
    if (shown !== this.shown) { this.shown = shown; this.emit() }
  }

  /** Show the result when Dev finishes a job or it goes to someone else. */
  private watchJob() {
    const job = this.world.job()
    const offer = this.world.offer?.request ?? null
    if (this.offered && offer !== this.offered && job !== this.offered) this.helpNotice = this.offered.match ? `${this.world.people[this.offered.requesterId].name.split(' ')[0]}’s request has gone to someone else.` : STILL_LOOKING
    this.offered = offer
    if (job) { this.jobId = job.id; this.justHelped = null; this.helpNotice = ''; return }
    if (this.jobId === null) return
    const r = this.world.requests.find((x) => x.id === this.jobId)
    if (r?.status === 'done') this.justHelped = r.id
    else this.helpNotice = r?.match ? 'That route changed, so someone else is going instead.' : STILL_LOOKING
    this.jobId = null
  }

  setTab(tab: Tab) {
    this.tab = tab
    this.watchId = null
    this.place = null
    this.preview = null
    this.wide = false
    this.emit()
  }
  watch(id: number) { this.watchId = this.watchId === id ? null : id; this.place = null; this.wide = false; this.emit() }
  /** Fly to a place and show what is happening there. */
  visit(place: PlaceId | null) {
    if (place) this.tab = 'Campus'
    this.place = place
    this.recentres++
    this.emit()
  }

  startHelping() {
    this.world.setHelping(true)
    this.playing = this.hasPlayed = true
    this.helpNotice = ''
    this.watchJob()
    this.emit()
  }
  stopHelping() { this.world.setHelping(false); this.offered = null; this.justHelped = null; this.helpNotice = ''; this.emit() }
  accept() {
    if (!this.world.accept()) this.helpNotice = 'You’d no longer make it in time, so we asked someone else.'
    this.wide = false
    this.watchJob()
    this.emit()
  }
  decline() {
    const r = this.world.offer?.request
    this.world.decline()
    this.offered = null
    this.helpNotice = r?.match ? 'No problem. Someone else is going.' : STILL_LOOKING
    this.emit()
  }
  dropJob(id: number) {
    this.world.cancelHelper(id)
    const r = this.world.requests.find((x) => x.id === id)
    this.jobId = null
    this.helpNotice = r?.match ? `${this.world.people[r.match.helperId].name.split(' ')[0]} is going instead.` : 'We’re looking for someone else.'
    this.emit()
  }
  /** Land on the offer minute, preserving pause so accepting uses the times on the card. */
  nextOffer() {
    this.world.setHelping(true)
    this.justHelped = null
    this.helpNotice = ''
    this.speed = 'normal'
    while (!this.world.offer && !this.world.job() && this.world.now < DAY_END) {
      this.world.advance(1 - this.world.now % 1)
    }
    this.watchJob()
    if (!this.world.offer && !this.world.job()) this.helpNotice = 'That was the last request today.'
    this.emit()
  }

  private showSearch(r: Request) {
    if (calm || !r.match) return
    this.search = { id: r.id, at: performance.now(), able: r.match.considered, feasible: r.match.feasible }
    setTimeout(() => this.emit(), SEARCH_MS / 2)
    setTimeout(() => this.emit(), SEARCH_MS + 20)
  }

  ask(r: NewRequest): Request {
    const req = this.world.post(r)
    this.draft = { text: '', edits: {} }
    this.composing = false
    this.focusId = req.id
    this.preview = null
    this.takeover = null
    this.wide = false
    this.showSearch(req)
    this.emit()
    return req
  }
  cancelHelper(id: number) {
    const r = this.world.requests.find((x) => x.id === id)
    const before = r?.match?.helperId
    if (!r || before === undefined || !this.world.cancelHelper(id)) return
    const now = r.match
    this.focusId = id
    this.takeover = now ? {
      id, helperId: now.helperId,
      text: `${displayName(this.world, before, [now.helperId])} can’t come. ${displayName(this.world, now.helperId, r.excluded)} is taking over.`,
    } : null
    this.showSearch(r)
    this.emit()
  }
  withdraw(id: number) {
    this.world.withdraw(id)
    if (this.focusId === id) this.focusId = this.world.requests.findLast((r) => r.mine)?.id ?? null
    this.emit()
  }
  skipTo(minute: number) {
    this.world.advance(Math.max(0, minute - this.world.now))
    this.watchJob()
    this.playing = this.hasPlayed = true
    this.speed = 'normal'
    this.wide = false
    this.emit()
  }
  setClosed(id: ClosureId, closed: boolean) {
    const request = this.requested()
    const before = request?.match
    const { replaced, waiting } = this.world.setClosed(id, closed)
    this.watchJob()
    const what = id === 'ramp' ? 'The ramp' : 'The path to Block B'
    const changes = []
    if (replaced) changes.push(`${replaced} upcoming ${replaced === 1 ? 'match was' : 'matches were'} replanned.`)
    if (waiting) changes.push(`${waiting} ${waiting === 1 ? 'request is' : 'requests are'} still open. ${STILL_LOOKING}`)
    this.notice = `${what} is ${closed ? 'closed' : 'open again'}. ${changes.join(' ') || 'No upcoming matches needed changing.'}`
    if (request && before && before !== request.match) {
      const after = request.match
      this.takeover = null
      if (after) {
        const name = displayName(this.world, after.helperId, [before.helperId, ...request.excluded])
        const action = before.helperId === after.helperId ? 'can still meet you' : 'is taking over'
        const text = `${what} is ${closed ? 'closed' : 'open again'}. ${name} ${action} at ${clock(after.start)}.`
        this.takeover = { id: request.id, helperId: after.helperId, text }
      }
    }
    this.emit()
  }
  setPreview(p: Preview | null) {
    if (p?.from === this.preview?.from && p?.to === this.preview?.to && p?.stepFree === this.preview?.stepFree) return
    this.preview = p
    this.emit()
  }
  setInset(i: Store['inset']) { if (i.left !== this.inset.left || i.bottom !== this.inset.bottom || i.top !== this.inset.top) { this.inset = i; this.emit() } }
  setFree(free: boolean) { if (free !== this.free) { this.free = free; this.emit() } }
  /** Swap between following the match and seeing the whole campus. */
  recentre() { if (this.place && !this.free) return this.visit(null); this.wide = this.free ? this.wide : !this.wide; this.free = false; this.recentres++; this.emit() }
  recentres = 0
  thank(t: Thanks) { this.thanks = [t, ...this.thanks]; this.emit() }
  set<K extends 'playing' | 'speed' | 'view' | 'focusId' | 'composing' | 'draft'>(k: K, v: Store[K]) {
    (this as Store)[k] = v
    if (k === 'playing' && v) this.hasPlayed = true
    if (k === 'focusId') { this.wide = false; this.place = null }
    this.emit()
  }
  restart() {
    this.day++
    this.world = new World({ seed: SEED, startAt: START, withVolunteer: true })
    this.draft = { text: '', edits: {} }
    this.composing = this.playing = this.hasPlayed = false
    Object.assign(this, { place: null, watchId: null, justHelped: null, helpNotice: '', jobId: null, offered: null, focusId: null, preview: null, search: null, notice: '', takeover: null, thanks: [], speed: 'normal', wide: false })
    this.emit()
  }
}

export const store = new Store()
export function useStore(): Store {
  useSyncExternalStore(store.subscribe, store.snapshot)
  return store
}
