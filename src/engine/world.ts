import { MEETING_PLACES, PLACES, Routes, placeById, pointAlong, type ClosureId, type PlaceId, type Point } from './campus'
import { askerSlots, bestOption, canOffer, COACHING_MINUTES, finishBy, fits, gapPlan, matchOneByOne, matchTogether, reach, toMatch, willing, type Option, type Pairing } from './match'
import { makePeople, ME, seatAt, VOLUNTEER, type PeopleOptions } from './people'
import { makeRng } from './rng'
import { TOPICS } from './topics'
import type { Busy, Person, Request } from './types'

export type Strategy = 'together' | 'greedy' | 'oneByOne' | 'askAround'
export type WorldOptions = PeopleOptions & { seed?: number; requests?: number; startAt?: number; strategy?: Strategy; cancelRate?: number }
export type NewRequest = Pick<Request, 'kind' | 'title' | 'from' | 'to' | 'topicId' | 'deadline' | 'startAt' | 'duration' | 'stepFree' | 'womenOnly' | 'urgent'>
export type Planned = NewRequest & { at: number; requesterId: number; helperCancels: boolean }

export const DAY_START = 8 * 60 + 30
export const DAY_END = 18 * 60
const GROUP_GAP = 0.45 // minutes between groups walking the same way, about 34 metres
const OFFER_MINUTES = 5 // how long the person using the app has to answer before someone else is asked
const REPLY_MINUTES = 3 // "ask around": how long each person takes to answer

/** A request put to the person using the app, with what it would mean for them. */
export type Offer = { request: Request; option: Option; until: number }

export class World {
  readonly seed: number
  readonly strategy: Strategy
  people: Person[]
  routes = new Routes()
  requests: Request[] = []
  now = DAY_START
  helping = false // the person using the app is taking requests
  offer: Offer | null = null
  private minute = DAY_START
  private planned: Planned[]
  private willCancel = new Set<number>()
  private missed = new Map<number, { lesson: Busy; left: Busy | null }>()
  private asked = new Map<number, { helperId: number; replyAt: number }>()
  private nextId = 1
  private injuryStaged = false
  private trips = new Map<string, number>()
  private ranks = new Map<string, number>()
  private groupWalks = new Map<number, { walk: Busy; shift: number }>()

  constructor(o: WorldOptions = {}) {
    this.seed = o.seed ?? 7
    this.strategy = o.strategy ?? 'together'
    this.people = makePeople(this.seed, o)
    this.planned = this.plan(o.requests ?? 40, o.cancelRate ?? 0.08)
    if (o.startAt) this.advance(o.startAt - this.now)
  }

  /** Requests come from people's real gaps, such as someone in the cafeteria who needs to reach their next class. */
  private plan(count: number, cancelRate: number): Planned[] {
    const rng = makeRng(this.seed * 7919 + 13)
    const out: Planned[] = []
    for (let tries = 0; out.length < count && tries < count * 30; tries++) {
      const p = this.people[rng.int(1, this.people.length - 1)]
      const gap = rng.int(0, p.busy.length - 2)
      const coaching = rng.chance(0.35)
      const lead = rng.int(18, 45)
      const topic = rng.pick(TOPICS)
      const stepFree = !coaching && rng.chance(0.4)
      const womenOnly = p.gender === 'woman' && rng.chance(0.2)
      const helperCancels = rng.chance(cancelRate)
      const prev = p.busy[gap]
      const next = p.busy[gap + 1]
      if (p.you || prev.end < DAY_START || next.start - prev.end < (coaching ? 50 : 25) || (!coaching && next.kind !== 'class')) continue
      const from = seatAt(p, prev.end)
      const hurt = stepFree && !!placeById[from].ground
      const shared = { requesterId: p.id, womenOnly, stepFree, helperCancels }
      if (hurt) {
        // They have been playing for a while, and need someone now.
        const at = prev.end + 14
        out.push({ ...shared, at, urgent: true, kind: 'help', title: injury(from), from, to: 'health', deadline: Math.min(at + 35, next.start - 1), duration: 0 })
        continue
      }
      out.push(coaching
        ? { ...shared, at: prev.end + 2, kind: 'coaching', title: `Stuck on ${topic.name}`, from: 'commons', to: 'commons', topicId: topic.id, deadline: next.start - 1, duration: COACHING_MINUTES }
        : { ...shared, at: Math.max(prev.end + 2, next.start - lead), kind: 'help', title: stepFree ? 'Carry a bag, no stairs' : 'Carry a bag to class', from, to: next.place, deadline: next.start, duration: 0 })
    }
    return out.sort((a, b) => a.at - b.at)
  }

  /** Try the injury with and without competing bookings. Keep later plans if the pickup is just as quick. */
  private prioritiseInjury(r: Request) {
    const p = this.people[r.requesterId]
    const now = Math.ceil(this.now)
    const lesson = p.busy.find((b) => b.kind === 'class' && b.end > now && b.start < finishBy(r))
    const bookings = this.requests.filter((x) => x.requesterId === p.id && !x.urgent &&
      (x.status === 'matched' || x.status === 'active') && x.match!.end > this.now)
      .sort((a, b) => a.match!.start - b.match!.start)
    if (!lesson && !bookings.length) return
    const left = lesson && lesson.start < now ? { ...lesson, end: now } : null
    const removed = new Set<number>()
    const available = (person: Person) => removed.size
      ? { ...person, busy: person.busy.filter((b) => !b.jobId || !removed.has(b.jobId)) }
      : person
    const earliest = (asker: Person) => {
      const slots = askerSlots(asker, r, now, this.routes)
      if (!slots.length) return Infinity
      let start = Infinity
      for (const person of this.people) {
        const helper = this.onDuty(person)
        if (!canOffer(helper, r)) continue
        const option = bestOption(this.settled(available(helper)), slots, r, now, this.routes)
        if (option) start = Math.min(start, option.start)
        if (start === slots[0].start) break
      }
      return start
    }
    let best = Infinity
    let cancel = 0
    let skip = false
    for (let i = 0; i <= bookings.length && best > now + 1; i++) {
      if (i) removed.add(bookings[i - 1].id)
      const asker = this.settled(available(p))
      const start = earliest(asker)
      if (start < best) { best = start; cancel = i; skip = false }
      if (!lesson || best === now + 1) continue
      const busy = asker.busy.flatMap((b) => b !== lesson ? [b] : left ? [left] : [])
      const sooner = earliest({ ...asker, busy })
      if (sooner < best) { best = sooner; cancel = i; skip = true }
    }
    for (const booking of bookings.slice(0, cancel)) {
      r.cancelled ??= []
      r.cancelled.push({ kind: booking.kind, title: booking.title, helperId: booking.match!.helperId })
      this.release(booking)
      this.withdraw(booking.id)
    }
    if (skip && lesson) {
      this.missed.set(r.id, { lesson, left })
      p.busy = this.settled(p).busy.flatMap((b) => b !== lesson ? [b] : left ? [left] : [])
    }
  }

  private attendAgain(r: Request) {
    const gone = this.missed.get(r.id)
    if (!gone) return
    const p = this.people[r.requesterId]
    const rest = p.busy.filter((b) => b !== gone.left)
    if (gone.lesson.end <= this.now || rest.some((b) => b.start < gone.lesson.end && b.end > gone.lesson.start)) return
    p.busy = [...rest, gone.lesson].sort((a, b) => a.start - b.start)
  }

  /** The walk someone is on at this moment, if any. */
  private walkOf(p: Person, t = this.now): Busy | null {
    const leg = this.legAt(p, t)
    const path = leg && leg.end > leg.start && t > leg.start ? this.routes.get(leg.from, leg.to, p.stepFree)?.points : undefined
    return leg && path ? { kind: 'walk', start: leg.start, end: leg.end, place: leg.from, endPlace: leg.to, label: 'walking', path } : null
  }
  /** The same person with their current walk written down, so new plans start from where it ends and nobody jumps back. */
  private settled(p: Person, walk = this.walkOf(p)): Person {
    return walk ? { ...p, busy: [...p.busy, walk].sort((a, b) => a.start - b.start) } : p
  }

  /** Requests that will come in later today, for the matching puzzle. */
  upcoming(): readonly Planned[] { return this.planned }

  /** Check Meera's own time and travel before looking for volunteers. */
  fitsMyDay(r: NewRequest): boolean {
    return askerSlots(this.settled(this.people[ME]), r, Math.ceil(this.now), this.routes).length > 0
  }

  post(r: NewRequest, requesterId = ME): Request {
    const mine = requesterId === ME
    const stepFree = r.stepFree || this.people[requesterId].stepFree
    const req: Request = { ...r, stepFree, id: this.nextId++, requesterId, postedAt: this.now, status: 'open', excluded: [], rematches: 0, mine }
    if (mine && this.goneHome()) return { ...req, status: 'unfilled' }
    this.requests.push(req)
    if (req.urgent) this.prioritiseInjury(req)
    if (mine) this.matchOpen([req])
    return req
  }

  goneHome(): boolean {
    return this.people[ME].busy.some((b) => b.kind === 'leave' && b.start <= this.now)
  }

  /** Move the clock. Work happens on whole minutes, so results don't depend on frame rate. */
  advance(minutes: number) {
    const target = Math.min(DAY_END, this.now + minutes)
    while (this.minute + 1 <= target) {
      this.now = ++this.minute
      this.step()
    }
    this.now = target
  }

  private step() {
    while (this.planned.length && this.planned[0].at <= this.now) {
      const { at: _at, requesterId, helperCancels, ...r } = this.planned.shift()!
      const req = this.post(r, requesterId)
      if (helperCancels) this.willCancel.add(req.id)
    }
    for (const r of this.requests) {
      if (r.status === 'matched' && r.match!.start <= this.now) r.status = 'active'
      if (r.status === 'active' && r.match!.end <= this.now) { r.status = 'done'; if (r.urgent) this.rest(r) }
      // A few helpers drop out shortly before, and the engine has to recover.
      if (r.status === 'matched' && this.people[r.match!.helperId].you) this.willCancel.delete(r.id)
      if (r.status === 'matched' && this.willCancel.has(r.id) && r.match!.start - this.now <= 10) {
        this.willCancel.delete(r.id)
        this.cancelHelper(r.id)
      }
      if (r.status === 'open' && ((r.startAt ?? finishBy(r)) <= this.now || (r.mine && this.goneHome()))) r.status = 'unfilled'
    }
    if (this.offer && this.now >= this.offer.until) this.decline()
    else this.refreshOffer()
    this.matchOpen(this.requests.filter((r) => r.status === 'open'))
  }

  // ---------- the person using the app, as a helper ----------

  private onDuty(p: Person): Person {
    return p.you && this.helping && !this.job() ? { ...p, onCall: true } : p
  }

  /** Their best way to do this request, or null if it doesn't fit their day. */
  private optionForVolunteer(r: Request): Option | null {
    const p = this.settled(this.people[VOLUNTEER])
    if (!p.you || !willing(p, r)) return null
    const now = Math.ceil(this.now)
    return bestOption(p, askerSlots(this.settled(this.people[r.requesterId]), r, now, this.routes), r, now, this.routes)
  }

  /** The request they have accepted and not finished. */
  job(): Request | undefined { return this.requests.find((r) => r.match?.helperId === VOLUNTEER && this.people[VOLUNTEER].you && (r.status === 'matched' || r.status === 'active')) }

  private makeOffer(open: Request[]) {
    if (!this.helping || this.offer || this.job()) return
    for (const request of open) {
      if (request.urgent) continue
      const option = request.mine ? null : this.optionForVolunteer(request)
      if (option) { this.offer = { request, option, until: this.now + OFFER_MINUTES }; return }
    }
  }

  /** Times move on and paths close while an offer waits, so work it out again. If it no longer fits, ask someone else. */
  private refreshOffer() {
    if (!this.offer) return
    const option = this.offer.request.status === 'open' ? this.optionForVolunteer(this.offer.request) : null
    if (option) this.offer = { ...this.offer, option }
    else this.decline()
  }

  /** After an injury nobody goes back to play: they stay at the Health Centre, then take it easy. */
  private rest(r: Request) {
    const p = this.people[r.requesterId]
    const now = p.seats.findLastIndex((s) => s.from <= this.now)
    p.seats = p.seats.map((s, i) => (i >= now && placeById[s.place].ground ? { ...s, place: i === now ? r.to : 'commons' } : s))
  }

  /** Say yes. False if their chance has passed, in which case someone else is asked. */
  accept(): boolean {
    if (!this.offer) return false
    const { request } = this.offer
    const option = request.status === 'open' ? this.optionForVolunteer(request) : null
    if (!option) { this.decline(); return false }
    this.offer = null
    this.confirm({ request, match: toMatch(option, [VOLUNTEER], [VOLUNTEER]) })
    return true
  }

  /** Say no, or don't answer in time: try another helper straight away. */
  decline() {
    const r = this.offer?.request
    this.offer = null
    if (!r) return
    r.excluded.push(VOLUNTEER)
    if (r.status === 'open') this.matchOpen([r])
  }

  setHelping(on: boolean) {
    this.helping = on
    if (!on) this.decline()
  }

  /** For the demo: someone playing right now gets hurt, and the person using the app could reach them. */
  stageInjury(): boolean {
    if (this.injuryStaged || this.offer || this.job()) return false
    for (const p of this.people) {
      const from = this.placeOf(p.id)
      if (p.id === ME || p.you || !from || !placeById[from].ground || p.busy.some((b) => b.kind === 'job' && b.end > this.now)) continue
      const r: NewRequest = { kind: 'help', title: injury(from), from, to: 'health', deadline: Math.floor(this.now) + 40, duration: 0, stepFree: true, womenOnly: false, urgent: true }
      const trial: Request = { ...r, id: -1, requesterId: p.id, postedAt: this.now, status: 'open', excluded: [], rematches: 0, mine: false }
      if (!this.optionForVolunteer(trial)) continue
      this.injuryStaged = true
      this.matchOpen([this.post(r, p.id)])
      return true
    }
    return false
  }

  /** The place someone is at, or null while they are walking or away. */
  placeOf(id: number): PlaceId | null {
    const at = this.positionOf(id, this.now)
    return at ? (PLACES.find((p) => p.door.x === at.x && p.door.z === at.z)?.id ?? null) : null
  }

  /** A student already walking can meet someone where that walk ends. */
  nextStop(id: number): PlaceId | undefined {
    const p = this.people[id]
    return this.legAt(p, this.now)?.to ?? p.busy.find((b) => b.kind === 'walk' && b.start <= this.now && this.now < b.end)?.endPlace
  }

  private matchOpen(all: Request[]) {
    this.makeOffer(all)
    const open = all.filter((r) => r !== this.offer?.request)
    if (!open.length) return
    const now = Math.ceil(this.now)
    const asking = new Set(open.map((r) => r.requesterId))
    const people = this.people.map((p) => (p.helps || p.teaches.length || asking.has(p.id) ? this.settled(this.onDuty(p)) : p))
    const pairs =
      this.strategy === 'together' ? matchTogether(open, people, now, this.routes)
      : this.strategy === 'greedy' ? matchOneByOne(open, people, now, this.routes, 'cost')
      : this.strategy === 'oneByOne' ? matchOneByOne(open, people, now, this.routes)
      : this.askAround(open, now, people)
    for (const pair of pairs) this.confirm(pair)
    // An immediate injury dispatch takes precedence over an unanswered ordinary offer.
    if (this.offer && this.job()) this.decline()
  }

  private confirm({ request, match }: Pairing) {
    request.match = match
    request.status = 'matched'
    request.confirmedAt = this.now
    const job: Busy = { kind: 'job', start: match.start, end: match.end, place: match.place, endPlace: match.to, label: 'another request', jobId: request.id, path: this.pathFor(request) }
    for (const id of [match.helperId, request.requesterId]) {
      const p = this.people[id]
      p.busy = [...this.settled(p).busy, job].sort((a, b) => a.start - b.start)
    }
  }

  /** Comparison method: message the nearest willing person, wait for a reply, then try the next one. */
  private askAround(open: Request[], now: number, people: Person[]): Pairing[] {
    const out: Pairing[] = []
    const taken = new Set<number>()
    for (const r of open) {
      const asked = this.asked.get(r.id)
      if (asked && asked.replyAt > now) continue
      if (asked) {
        this.asked.delete(r.id)
        const helper = people[asked.helperId]
        const o = canOffer(helper, r) ? bestOption(helper, askerSlots(people[r.requesterId], r, now, this.routes), r, now, this.routes) : null
        if (o && !taken.has(helper.id) && !taken.has(r.requesterId)) {
          taken.add(helper.id).add(r.requesterId)
          out.push({ request: r, match: toMatch(o, [helper.id], [helper.id]) })
          continue
        }
        r.excluded.push(helper.id)
      }
      const at = r.kind === 'help' ? r.from : MEETING_PLACES[0]
      const able = this.people.filter((p) => canOffer(p, r))
      const nearest = able
        .map((p) => ({ p, d: this.metresFrom(p, at) }))
        .filter((x) => Number.isFinite(x.d))
        .sort((a, b) => a.d - b.d || a.p.id - b.p.id)[0]
      if (nearest) this.asked.set(r.id, { helperId: nearest.p.id, replyAt: now + REPLY_MINUTES })
    }
    return out
  }

  private metresFrom(p: Person, place: PlaceId): number {
    const pos = this.positionOf(p.id, this.now)
    const door = placeById[place].door
    return pos ? Math.hypot(pos.x - door.x, pos.z - door.z) : Infinity
  }

  private release(r: Request) {
    for (const id of [r.match!.helperId, r.requesterId]) this.people[id].busy = this.people[id].busy.filter((b) => b.jobId !== r.id)
    r.match = undefined
    r.status = 'open'
    r.rematches++
  }

  /** The helper can't come: free their time, don't offer them this request again, and rematch at once. */
  cancelHelper(id: number): boolean {
    const r = this.requests.find((x) => x.id === id)
    if (r?.status !== 'matched') return false
    r.excluded.push(r.match!.helperId)
    this.release(r)
    this.matchOpen([r])
    return true
  }

  withdraw(id: number) {
    const r = this.requests.find((x) => x.id === id)
    if (!r || (r.status !== 'matched' && r.status !== 'open')) return
    if (r.match) this.release(r)
    this.attendAgain(r)
    if (this.offer?.request === r) this.offer = null
    this.requests = this.requests.filter((x) => x !== r)
  }

  /** Retry broken matches immediately and count only confirmed replacements as successes. */
  setClosed(id: ClosureId, closed: boolean) {
    const next = new Set(this.routes.closed)
    if (closed) next.add(id)
    else next.delete(id)
    // Ordinary walks are normally inferred from gaps. Lock in their paths before changing the map.
    for (const p of this.people) {
      // The crowd may be a little ahead of or behind the timetable. Preserve that offset too.
      const at = this.drawTime(p, this.now)
      const previous = this.groupWalks.get(p.id)
      if (at !== null && at !== this.now && (!previous || this.now + previous.shift >= previous.walk.end)) {
        const walk = this.walkOf(p, at)
        if (walk) this.groupWalks.set(p.id, { walk, shift: at - this.now })
      }
      p.busy = this.settled(p).busy
    }
    this.routes = new Routes(next)
    const broken = this.requests.filter((r) => r.status === 'matched' && !this.stillWorks(r))
    for (const r of broken) this.release(r)
    this.refreshOffer()
    this.matchOpen(this.requests.filter((r) => r.status === 'open')) // a reopened path may also help people still waiting
    // Walks that haven't started take the new route. Walks already under way finish on the old one.
    for (const r of this.requests) {
      if (r.status !== 'matched') continue
      for (const id of [r.match!.helperId, r.requesterId]) this.people[id].busy = this.people[id].busy.map((b) => (b.jobId === r.id ? { ...b, path: this.pathFor(r) } : b))
    }
    const replaced = broken.filter((r) => r.match).length
    return { replaced, waiting: broken.length - replaced }
  }

  private pathFor(r: Request): Point[] | undefined {
    const { place, to } = r.match!
    return place === to ? undefined : this.routes.get(place, to, r.stepFree)?.points
  }

  private stillWorks(r: Request): boolean {
    const { helperId, place: from, to, start, end } = r.match!
    if (end > finishBy(r) || (r.startAt !== undefined && r.startAt !== start)) return false
    const assisted = r.kind === 'help'
    if (assisted && this.routes.minutes(from, to, { stepFree: r.stepFree, assisted }) > end - start) return false
    const check = (personId: number) => {
      const p = this.people[personId]
      return fits({ ...p, busy: p.busy.filter((b) => b.jobId !== r.id) }, { from, to, start, end }, Math.ceil(this.now), this.routes, { stepFree: r.stepFree, assisted })
    }
    const helper = check(helperId)
    if (!helper || helper.detour > reach(this.people[helperId], r) || !check(r.requesterId)) return false
    Object.assign(r.match!, helper)
    return true
  }

  /**
   * Where to draw someone. Everyone leaves class at the same minute, so without this they would walk in one lump.
   * Spare minutes are used to spread departures out: people in the same slot walk as a small group, with gaps between groups.
   */
  drawnPosition(id: number, t: number): Point | null {
    const saved = this.groupWalks.get(id)
    if (saved) {
      const { walk, shift } = saved
      const at = t + shift
      if (at >= walk.start && at < walk.end) return pointAlong(walk.path!, (at - walk.start) / (walk.end - walk.start))
      if (at >= walk.end && t < walk.end) return null // the group is already inside
    }
    const at = this.drawTime(this.people[id], t)
    return at === null ? null : this.positionOf(id, at)
  }

  private drawTime(p: Person, t: number): number | null {
    const { id } = p
    const i = p.busy.findLastIndex((x) => x.start <= t)
    const b = p.busy[i]
    const next = p.busy[i + 1]
    if (t < b.end) return b.kind === 'class' && id !== ME ? null : t
    if (!next || id === ME || b.kind === 'job' || next.kind === 'job') return t
    const { seat, toSeat, onward, viaSeat, direct } = gapPlan(p, b, next, this.routes)
    const spare = next.start - b.end - (viaSeat ? toSeat + onward : direct)
    const spread = Math.max(0, Math.min(5, viaSeat ? spare / 2 : spare))
    const leavingClass = viaSeat && t < next.start - onward - spread
    const from = leavingClass || !viaSeat ? b.endPlace : seat
    const to = leavingClass ? seat : next.place
    const shift = Math.min(spread, this.groupSlot(id, `${from}>${to}@${leavingClass ? b.end : next.start}`, spread) + (id % 3) * 0.02)
    const at = leavingClass ? t - shift : t + shift
    return at < b.end || at >= next.start ? null : at // null: still inside, or already in
  }

  /** People making the same trip are dealt into groups of three and two, and each group sets off a little after the last. */
  private groupSlot(id: number, trip: string, spread: number): number {
    const own = `${id}|${trip}`
    let rank = this.ranks.get(own)
    if (rank === undefined) {
      rank = this.trips.get(trip) ?? 0
      this.trips.set(trip, rank + 1)
      this.ranks.set(own, rank)
    }
    const slots = Math.max(1, Math.floor(spread / GROUP_GAP))
    const offset = ([...trip].reduce((n, c) => (n * 31 + c.charCodeAt(0)) % 997, 7) / 997) * GROUP_GAP // so two trips on one path don't merge
    return (Math.floor((rank * 2) / 5) % slots) * GROUP_GAP + offset
  }

  /** Where someone is at time t, or null when they are not on campus. */
  positionOf(id: number, t: number): Point | null {
    const p = this.people[id]
    const door = (place: PlaceId) => placeById[place].door
    const i = p.busy.findLastIndex((b) => b.start <= t)
    const b = p.busy[Math.max(0, i)]
    if (t < b.end) {
      if (b.kind === 'arrive' || b.kind === 'leave') return null
      return b.path ? pointAlong(b.path, (t - b.start) / (b.end - b.start)) : door(b.place)
    }
    const next = p.busy[i + 1]
    if (!next) return null
    const leg = this.legAt(p, t)
    if (leg) {
      const r = this.routes.get(leg.from, leg.to, p.stepFree)
      return r ? pointAlong(r.points, leg.end > leg.start ? (t - leg.start) / (leg.end - leg.start) : 1) : door(leg.from)
    }
    const { viaSeat, seat } = gapPlan(p, b, next, this.routes)
    return door(viaSeat ? seat : b.endPlace)
  }

  /** The leg being walked at time t between two commitments, or null when standing still. */
  private legAt(p: Person, t: number): { from: PlaceId; to: PlaceId; start: number; end: number } | null {
    const i = p.busy.findLastIndex((b) => b.start <= t)
    const b = p.busy[i]
    const next = p.busy[i + 1]
    if (!b || !next || t < b.end) return null
    const { seat, toSeat, onward, viaSeat, direct } = gapPlan(p, b, next, this.routes)
    if (viaSeat) {
      if (t < b.end + toSeat) return { from: b.endPlace, to: seat, start: b.end, end: b.end + toSeat }
      if (t < next.start - onward) return null
      return { from: seat, to: next.place, start: next.start - onward, end: next.start }
    }
    const leave = Math.max(b.end, next.start - direct)
    return t < leave ? null : { from: b.endPlace, to: next.place, start: leave, end: next.start }
  }
}

const injury = (place: PlaceId) => `Hurt my ankle playing ${place === 'football' ? 'football' : 'badminton'}`
