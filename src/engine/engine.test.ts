import { describe, expect, it } from 'vitest'
import { PLACES, placeById, Routes } from './campus'
import { assign } from './match'
import { parseRequest } from './parse'
import { ME, VOLUNTEER } from './people'
import { easiestFirst, makePuzzle, PUZZLE_SEEDS, score } from './puzzle'
import { makeRng } from './rng'
import { findTopic } from './topics'
import { DAY_END, World, type NewRequest } from './world'

const bag: NewRequest = { kind: 'help', title: 'Carry my bag', from: 'library', to: 'blockC', deadline: 660, duration: 0, stepFree: true, womenOnly: false }

/** Nobody is double-booked, and everyone can walk from each commitment to the next in time. */
function checkEveryone(w: World) {
  for (const p of w.people) {
    for (let i = 1; i < p.busy.length; i++) {
      const a = p.busy[i - 1]
      const b = p.busy[i]
      expect(b.start).toBeGreaterThanOrEqual(a.end)
      if (a.kind === 'job' || b.kind === 'job') expect(a.end + w.routes.minutes(a.endPlace, b.place, { stepFree: p.stepFree })).toBeLessThanOrEqual(b.start)
    }
  }
}

describe('routes', () => {
  it('avoids stairs on step-free routes', () => {
    const r = new Routes()
    expect(r.get('library', 'blockC')!.usesStairs).toBe(true)
    expect(r.get('library', 'blockC', true)!.usesStairs).toBe(false)
  })
  it('goes the long way round when the ramp closes', () => {
    const open = new Routes().get('library', 'blockC', true)!
    const closed = new Routes(new Set(['ramp'] as const)).get('library', 'blockC', true)!
    expect(closed.metres).toBeGreaterThan(open.metres)
  })
})

describe('every place', () => {
  it('has its own step-free route to and from every other place', () => {
    const r = new Routes()
    for (const stepFree of [false, true]) for (const a of PLACES) for (const b of PLACES) {
      const route = r.get(a.id, b.id, stepFree)!
      expect(route.points[0]).toEqual(a.door)
      expect(route.points[route.points.length - 1]).toEqual(b.door)
      if (stepFree) expect(route.usesStairs).toBe(false)
    }
  })
  it('includes sports areas that students really use, and that a request can name', () => {
    const w = new World({ startAt: 615 })
    const playing = w.people.filter((p) => { const at = w.positionOf(p.id, w.now); return at && PLACES.some((x) => x.ground && x.door.x === at.x && x.door.z === at.z) })
    expect(playing.length).toBeGreaterThan(5)
    expect(parseRequest('I twisted my ankle, walk me from the football ground to the health centre', 615)).toMatchObject({ kind: 'help', from: 'football', to: 'health', stepFree: true })
    expect(parseRequest('meet me at the canteen', 615).from).toBe('canteen')
  })
})

describe('assignment', () => {
  it('fills both requests where taking the cheapest pair first fills only one', () => {
    expect(assign([[1, 2], [1, null]])).toEqual([1, 0])
  })
  it('helps the person who is hurt first when there is only one helper', () => {
    expect(assign([[1], [9]])).toEqual([0, -1])
    expect(assign([[1], [9]], [10_000, 100_000])).toEqual([-1, 0])
  })
  it('leaves a request unfilled rather than using an impossible pair', () => {
    expect(assign([[null], [3]])).toEqual([-1, 0])
  })
  it('agrees with trying every combination on random tables', () => {
    const rng = makeRng(3)
    for (let k = 0; k < 150; k++) {
      const n = rng.int(1, 4)
      const m = rng.int(1, 4)
      const c = Array.from({ length: n }, () => Array.from({ length: m }, () => (rng.chance(0.35) ? null : rng.int(0, 20))))
      let best = Infinity
      const go = (i: number, used: number, sum: number) => {
        if (i === n) { best = Math.min(best, sum); return }
        go(i + 1, used, sum + 10_000)
        c[i].forEach((x, j) => { if (x !== null && !(used & (1 << j))) go(i + 1, used | (1 << j), sum + x) })
      }
      go(0, 0, 0)
      expect(assign(c).reduce((s, j, i) => s + (j < 0 ? 10_000 : c[i][j]!), 0)).toBe(best)
    }
  })
})

describe('the matching puzzle', () => {
  it('has a trap in every round, and an answer nobody can beat', () => {
    for (const seed of PUZZLE_SEEDS) {
      const p = makePuzzle(seed)!
      const best = score(p, p.best)
      expect(best.helped).toBe(5)
      expect(score(p, easiestFirst(p)).helped).toBeLessThan(5)
      const go = (i: number, plan: number[]) => { // every possible plan
        if (i === p.rows.length) {
          const s = score(p, plan)
          expect(s.helped < best.helped || s.extra >= best.extra).toBe(true)
          return
        }
        go(i + 1, [...plan, -1])
        for (const c of p.rows[i].choices) if (!plan.includes(c.helperId)) go(i + 1, [...plan, c.helperId])
      }
      go(0, [])
    }
  })
})

describe('a simulated day', () => {
  it('never double-books anyone or makes them late, on ten different days', () => {
    for (let seed = 1; seed <= 10; seed++) {
      const w = new World({ seed, requests: 80 })
      w.advance(DAY_END)
      expect(w.requests.length).toBeGreaterThan(40)
      checkEveryone(w)
      for (const r of w.requests) {
        if (!r.match) continue
        expect(r.match.end).toBeLessThanOrEqual(r.deadline)
        expect(r.match.detour).toBeLessThanOrEqual(w.people[r.match.helperId].maxDetour + (r.urgent ? 10 : 0))
        if (r.womenOnly) expect(w.people[r.match.helperId].gender).toBe('woman')
      }
    }
  }, 60_000)
  it('gives the same result for the same seed, whatever the frame rate', () => {
    const a = new World({ seed: 4 })
    const b = new World({ seed: 4 })
    a.advance(400)
    for (let i = 0; i < 1600; i++) b.advance(0.25)
    expect(a.requests).toEqual(b.requests)
  })
})

describe('people walking', () => {
  it('spreads people out instead of moving them in one lump', () => {
    const w = new World({ startAt: 10 * 60 + 54 })
    const spots = new Map<string, number>()
    let walking = 0
    for (const p of w.people) {
      const at = w.drawnPosition(p.id, w.now)
      if (!at || Object.values(placeById).some(({ door }) => door.x === at.x && door.z === at.z)) continue
      walking++
      const k = `${Math.round(at.x / 4)},${Math.round(at.z / 4)}`
      spots.set(k, (spots.get(k) ?? 0) + 1)
    }
    expect(walking).toBeGreaterThan(10)
    const sizes = [...spots.values()]
    // Two groups may cross on the same path, but most of the campus moves in twos and threes.
    expect(sizes.filter((n) => n <= 3).length / sizes.length).toBeGreaterThan(0.85)
    expect(Math.max(...sizes)).toBeLessThanOrEqual(6)
  })
})

describe('the demo story', () => {
  const start = () => {
    const w = new World({ startAt: 10 * 60 + 15 })
    return { w, r: w.post(bag) }
  }
  it('finds a helper at once, then a different one after a cancellation', () => {
    const { w, r } = start()
    expect(r.status).toBe('matched')
    const first = r.match!.helperId
    expect(w.cancelHelper(r.id)).toBe(true)
    expect(r.status).toBe('matched')
    expect(r.match!.helperId).not.toBe(first)
    expect(w.people[first].busy.some((b) => b.jobId === r.id)).toBe(false)
    checkEveryone(w)
  })
  it('replans when the ramp closes', () => {
    const { w, r } = start()
    w.setClosed('ramp', true)
    expect(r.status).toBe('matched')
    expect(r.match!.end - r.match!.start).toBe(w.routes.minutes('library', 'blockC', { stepFree: true, assisted: true }))
    checkEveryone(w)
  })
  it('does not move people who are already walking when a path closes', () => {
    const { w, r } = start()
    w.advance(r.match!.start + 4 - w.now)
    const before = w.positionOf(ME, w.now)
    w.setClosed('ramp', true)
    expect(w.positionOf(ME, w.now)).toEqual(before)
  })
  it('does not disturb a match when an unrelated path closes', () => {
    const w = new World({ startAt: 615 })
    const r = w.post({ kind: 'coaching', title: '3NF', from: 'commons', to: 'commons', topicId: 'normal', deadline: 1020, duration: 30, stepFree: false, womenOnly: false })
    const before = { ...r.match! }
    w.setClosed('ramp', true)
    expect(r.match).toEqual(before)
    // The avenue, in contrast, changes the coach's onward walk to Block A.
    w.setClosed('avenue', true)
    expect(r.match).toEqual({ ...before, detour: 2 })
  })
  it('puts the helper and Meera in the same place for the whole walk', () => {
    const { w, r } = start()
    const m = r.match!
    for (const t of [m.start, (m.start + m.end) / 2, m.end - 0.1]) expect(w.positionOf(m.helperId, t)).toEqual(w.positionOf(ME, t))
  })
  it('finds a coach who knows the topic', () => {
    const w = new World({ startAt: 11 * 60 + 51 })
    const r = w.post({ kind: 'coaching', title: '3NF', from: 'commons', to: 'commons', topicId: 'normal', deadline: 835, duration: 30, stepFree: true, womenOnly: false })
    expect(r.status).toBe('matched')
    expect(w.people[r.match!.helperId].teaches).toContain('normal')
  })
})

describe('when someone is hurt', () => {
  const hurt: NewRequest = { kind: 'help', title: 'Hurt my ankle', from: 'football', to: 'health', deadline: 665, duration: 0, stepFree: true, womenOnly: false }
  it('finds someone who would otherwise be too far away, and soon', () => {
    const calm = new World({ seed: 15, startAt: 615 }).post(hurt)
    const urgent = new World({ seed: 15, startAt: 615 }).post({ ...hurt, urgent: true })
    expect(calm.status).toBe('open')
    expect(urgent.status).toBe('matched')
    expect(urgent.match!.start - 615).toBeLessThanOrEqual(15)
  })
  it('lets them miss a class if there is no time to do both', () => {
    const w = new World({ seed: 15, startAt: 655 })
    const r = w.post({ ...hurt, from: 'library', deadline: 700, urgent: true })
    expect(r.status).toBe('matched')
    expect(w.people[ME].busy.some((b) => b.kind === 'class' && b.start === 660)).toBe(false)
    checkEveryone(w)
  })
  it('starts from where someone has walked to, not from where they set off', () => {
    const w = new World({ seed: 15, startAt: 615, withVolunteer: true })
    w.advance(658.5 - w.now)
    const before = w.positionOf(ME, w.now)!
    expect(w.placeOf(ME)).toBeNull()
    const r = w.post({ ...hurt, from: 'blockC', deadline: 703, urgent: true })
    expect(r.status).toBe('matched')
    expect(w.positionOf(ME, w.now)).toEqual(before)
    for (let t = w.now; t < r.match!.end; t += 0.25) {
      const a = w.positionOf(ME, t)!
      const b = w.positionOf(ME, t + 0.25)!
      expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeLessThan(25)
    }
  })
  it('lets them leave the class they are in, keeps later ones, and undoes it when cancelled', () => {
    const w = new World({ seed: 15, startAt: 661 })
    const classes = () => w.people[ME].busy.filter((b) => b.kind === 'class').map((b) => [b.start, b.end])
    const before = classes()
    const r = w.post({ ...hurt, from: 'blockC', deadline: 705, urgent: true })
    expect(r.status).toBe('matched')
    expect(classes()).toContainEqual([840, 890])
    w.withdraw(r.id)
    expect(classes()).toEqual(before)
  })
  it('sends whoever can arrive soonest', () => {
    for (const at of [615, 700, 786, 870]) {
      const w = new World({ seed: 15, startAt: at })
      const r: NewRequest = { ...hurt, from: 'commons', deadline: at + 45 }
      const calm = new World({ seed: 15, startAt: at })
      const m = w.post({ ...r, urgent: true }).match
      const other = calm.post(r).match
      if (m && other) expect(m.start).toBeLessThanOrEqual(other.start)
    }
  })
  it('reads it from a sentence, but does not treat a deadline as an emergency', () => {
    expect(parseRequest('I twisted my ankle at the football ground', 615)).toMatchObject({ kind: 'help', urgent: true, from: 'football', to: 'health' })
    expect(parseRequest('I am hurt. Can you join me at the library?', 615)).toMatchObject({ kind: 'help', urgent: true })
    expect(parseRequest('urgent, I don’t get recursion', 615)).toMatchObject({ kind: 'coaching', urgent: false })
    expect(parseRequest('I’m on crutches. Carry my bag to Block C', 615).urgent).toBe(false)
  })
})

describe('being the helper', () => {
  const start = () => {
    const w = new World({ seed: 15, startAt: 615, withVolunteer: true })
    w.setHelping(true)
    return w
  }
  const ordinaryOffer = () => {
    const w = start()
    w.advance(652 - w.now)
    expect(w.offer?.request.kind).toBe('coaching')
    return w
  }
  it('is never matched without opting in', () => {
    const w = new World({ seed: 15, withVolunteer: true })
    w.advance(DAY_END)
    expect(w.requests.some((r) => r.match?.helperId === VOLUNTEER)).toBe(false)
  })
  it('offers ordinary requests, and yes means a real, feasible job', () => {
    const w = ordinaryOffer()
    const r = w.offer!.request
    expect(r.status).toBe('open')
    expect(w.accept()).toBe(true)
    expect(w.job()).toBe(r)
    checkEveryone(w)
    w.advance(r.match!.end - w.now + 1)
    expect(r.status).toBe('done')
    expect(w.job()).toBeUndefined()
  })
  it('asks someone else straight away after a no, or after no answer', () => {
    const no = ordinaryOffer()
    const a = no.offer!.request
    no.decline()
    expect(a.match?.helperId).not.toBe(VOLUNTEER)
    expect(a.excluded).toContain(VOLUNTEER)
    const silent = ordinaryOffer()
    const b = silent.offer!.request
    silent.advance(6)
    expect(silent.offer?.request).not.toBe(b)
    expect(b.excluded).toContain(VOLUNTEER)
  })
  it('passes an offer on at once when a closed path makes it impossible', () => {
    const w = ordinaryOffer()
    const r = w.offer!.request
    w.setClosed('ramp', true)
    if (w.offer?.request === r) { expect(w.accept()).toBe(true); expect(w.job()).toBe(r) } else expect(r.excluded).toContain(VOLUNTEER)
  })
  it('keeps the offered times true while it waits', () => {
    const w = ordinaryOffer()
    w.advance(3)
    if (!w.offer) return
    const shown = w.offer.option.start
    w.accept()
    expect(w.job()!.match!.start).toBe(shown)
  })
  it('does not send an injured player back to the game', () => {
    const w = start()
    const player = w.people.find(p => !p.you && w.placeOf(p.id) === 'football' && p.busy.every(b => b.end <= w.now || b.start > w.now + 40))!
    const r = w.post({ ...bag, urgent: true, from: 'football', to: 'health' }, player.id)
    w.advance(1)
    if (w.offer) w.accept()
    expect(r.status).toBe('matched')
    w.advance(r.match!.end - w.now + 10)
    expect(['football', 'badminton']).not.toContain(w.placeOf(r.requesterId))
  })
  it('stays possible all day, saying yes to everything', () => {
    for (let seed = 1; seed <= 6; seed++) {
      const w = new World({ seed, withVolunteer: true, requests: 80 })
      w.setHelping(true)
      while (w.now < DAY_END) { if (w.offer) w.accept(); w.advance(1) }
      expect(w.requests.some((r) => r.match?.helperId === VOLUNTEER && r.status === 'done')).toBe(true)
      checkEveryone(w)
    }
  }, 30_000)
})

describe('reading a request', () => {
  it('reads places, time and step-free needs', () => {
    expect(parseRequest("I'm on crutches, carry my bag from the library to Block C by 11", 615)).toMatchObject({ kind: 'help', from: 'library', to: 'blockC', by: 660, stepFree: true })
  })
  it('understands that someone cannot use stairs, however they write it', () => {
    for (const s of ["I can't use stairs", 'I can’t take the stairs', 'I cannot climb steps']) expect(parseRequest(s, 615).stepFree).toBe(true)
    expect(parseRequest('meet me by the stairs', 615).stepFree).toBe(false)
  })
  it('ignores a time after the campus has closed', () => {
    expect(parseRequest('to Block C by 11', 12 * 60)).toMatchObject({ by: undefined, tooLate: true })
    expect(parseRequest('to Block C', 12 * 60).tooLate).toBe(false)
  })
  it('matches a topic by related words, not only its name', () => {
    expect(findTopic('what is a transitive dependency??')!.id).toBe('normal')
    expect(parseRequest("I don't get 3NF", 615)).toMatchObject({ kind: 'coaching', topic: { id: 'normal' } })
    expect(parseRequest('notes on recursion', 615).kind).toBe('notes')
  })
  it('does not find topics inside other words', () => {
    expect(findTopic('I feel disjointed')).toBeNull()
  })
})
