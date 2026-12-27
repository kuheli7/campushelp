import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, expect, it, vi } from 'vitest'
import { PLACES } from './campus'
import { askerSlots, bestOption, COACHING_MINUTES } from './match'
import { parseRequest } from './parse'
import { ME, VOLUNTEER } from './people'
import { topicById } from './topics'
import { World, type NewRequest } from './world'

const bag: NewRequest = { kind: 'help', title: 'Carry my bag', from: 'library', to: 'blockC', deadline: 660, duration: 0, stepFree: true, womenOnly: false }
const opening = { seed: 15, startAt: 615, withVolunteer: true }

async function demoStore() {
  vi.stubGlobal('window', { matchMedia: () => ({ matches: true }) })
  const ui = await import('../ui/store')
  ui.store.restart()
  vi.spyOn(ui, 'useStore').mockReturnValue(ui.store)
  return ui.store
}

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

it('leaves Block C at 11:15 for earlier injury help even when a later slot fits', () => {
  const w = new World({ ...opening, startAt: 675 })
  const r = w.post({ ...bag, from: 'blockC', to: 'health', urgent: true, deadline: 720 })
  expect(r.match?.start).toBe(677)
  expect(w.people[ME].busy.find((b) => b.start === 660)?.end).toBe(675)
  w.withdraw(r.id)
  expect(w.people[ME].busy.find((b) => b.start === 660)?.end).toBe(710)
})

it('keeps the ordinary 10:58 walk on its original path when the ramp closes', () => {
  const w = new World({ ...opening, startAt: 658 })
  const times = [658, 658.25, 659, 659.75, 660]
  const track = () => times.map((t) => w.positionOf(ME, t))
  const before = track()
  expect(w.placeOf(ME)).toBeNull()
  w.setClosed('ramp', true)
  expect(track()).toEqual(before)
})

it('preserves staggered group walks on the map through a closure', () => {
  const w = new World({ ...opening, startAt: 658, requests: 0 })
  const track = () => w.people.map((p) => w.drawnPosition(p.id, w.now))
  const before = track()
  w.setClosed('avenue', true)
  const after = track()
  for (const [id, point] of before.entries()) {
    if (point && !PLACES.some(({ door }) => point.x === door.x && point.z === door.z)) expect(after[id]).toEqual(point)
  }
})

it('dispatches the 10:16 helper immediately instead of holding the injury for Dev', () => {
  const w = new World(opening)
  w.setHelping(true)
  expect(w.stageInjury()).toBe(true)
  const r = w.requests.at(-1)!
  expect(r.match?.start).toBe(616)
  expect(r.confirmedAt).toBe(615)
  expect(r.match?.helperId).not.toBe(VOLUNTEER)
  expect(w.offer).toBeNull()
})

it('sends an opted-in Dev immediately when only he can help with the injury', () => {
  const w = new World({ ...opening, helperShare: 0, requests: 0 })
  w.setHelping(true)
  expect(w.stageInjury()).toBe(true)
  expect(w.offer).toBeNull()
  expect(w.job()?.confirmedAt).toBe(615)
  expect(w.job()?.match?.start).toBe(619)
})

it('fits four volunteers, takes over immediately and replans the step-free walk when the ramp closes', async () => {
  const s = await demoStore()
  const w = s.world
  expect(w.now).toBe(615)
  const r = s.ask(bag)
  const first = r.match!
  expect(first.feasible.length).toBeGreaterThanOrEqual(3)
  expect(w.people[first.helperId].name).toBe('Fatima R.')
  expect(first).toMatchObject({ start: 643, end: 650, next: 'blockC', nextStart: 660, detour: 3 })
  s.cancelHelper(r.id)
  expect(r.confirmedAt).toBe(615)
  expect(r.match?.helperId).not.toBe(first.helperId)
  expect(r.match).toMatchObject({ start: 645, end: 652 })
  expect(s.takeover?.text).toContain('Yash is taking over')
  s.setClosed('ramp', true)
  expect(r.rematches).toBe(2)
  expect(r.match).toMatchObject({ start: 638, end: 647 })
  expect(w.routes.get(r.from, r.to, r.stepFree)?.usesStairs).toBe(false)
  expect(s.notice).toContain('1 upcoming match was replanned')
  expect(s.takeover?.text).toContain('Arjun is taking over at 10:38 am')
})

it('sends someone faster than Dev for the staged injury and offers Dev a walk within 45 minutes', async () => {
  const s = await demoStore()
  const w = s.world
  const now = w.now
  // Compare against the same timetables before the injury reserves the student's time.
  const before = w.people.map((p) => ({ ...p }))
  s.startHelping()
  const injury = w.requests.at(-1)!
  expect(injury.urgent).toBe(true)
  const slots = askerSlots(before[injury.requesterId], injury, now, w.routes)
  const dev = bestOption(before[VOLUNTEER], slots, injury, now, w.routes)!
  expect(dev.start).toBe(620)
  expect(injury.match!.start).toBeLessThan(dev.start)
  expect(injury.match!.helperId).not.toBe(VOLUNTEER)
  expect(s.helpNotice).toBe('Divya is hurt. Ananya can get there first, at 10:16 am.')
  s.nextOffer()
  expect(w.now - now).toBeLessThanOrEqual(45)
  expect(w.now).toBe(633)
  const { request, option, until } = w.offer!
  expect(w.people[request.requesterId].name).toBe('Priya N.')
  expect(request.urgent).toBeFalsy()
  expect(request).toMatchObject({ kind: 'help', stepFree: true, from: 'library', to: 'labs' })
  expect(option).toMatchObject({ start: 635, end: 639, nextStart: 720 })
  expect(until).toBe(638)
})

it('finds a coach for the transitive dependency example on the opening day', async () => {
  const { world } = await demoStore()
  const title = 'I don’t get transitive dependency'
  const draft = parseRequest(title, world.now)
  expect(draft.kind).toBe('coaching')
  const r = world.post({ ...bag, title, kind: 'coaching', topicId: draft.topic!.id, duration: COACHING_MINUTES, deadline: 1020 })
  expect(r.match).toMatchObject({ place: 'commons', start: 772, end: 802 })
  const coach = world.people[r.match!.helperId]
  expect(coach.name).toBe('Imran R.')
  expect(coach.teaches).toContain('normal')
})

it('reports a failed ramp rematch separately from a replacement', () => {
  const w = new World({ ...opening, requests: 0 })
  for (const p of w.people) p.helps = p.id === 2
  const r = w.post(bag)
  expect(r.status).toBe('matched')
  const result = w.setClosed('ramp', true)
  expect(r.status).toBe('open')
  expect(result).toEqual({ replaced: 0, waiting: 1 })
  w.advance(45)
  expect(r.status).toBe('unfilled')
  const other = new World({ ...opening, seed: 7, requests: 0 })
  other.post(bag)
  expect(other.setClosed('ramp', true)).toEqual({ replaced: 1, waiting: 0 })
})

it('tells Campus when the ramp closure leaves nobody free', async () => {
  const s = await demoStore()
  s.world = new World({ ...opening, requests: 0 })
  for (const p of s.world.people) p.helps = p.id === 2
  s.ask(bag)
  s.setClosed('ramp', true)
  expect(s.notice).toContain('No one else is free yet')
  expect(s.notice).not.toContain('replanned')
})

it('allows four step-free minutes from coaching to Block C even without a request flag', () => {
  const w = new World({ ...opening, requests: 0 })
  const r = { ...bag, kind: 'coaching' as const, topicId: 'normal', duration: 30, stepFree: false,
    requesterId: ME, postedAt: w.now, mine: true, status: 'open' as const, id: 1, excluded: [], rematches: 0 }
  const slots = askerSlots(w.people[ME], r, w.now, w.routes).filter((s) => s.to === 'canteen')
  expect(slots.at(-1)?.end).toBe(656)
})

it('replaces Ask with Restart the day when Meera goes home at 3:58', async () => {
  const s = await demoStore()
  const { Ask } = await import('../ui/Ask')
  const render = () => renderToStaticMarkup(createElement(Ask))
  s.world = new World({ ...opening, startAt: 957, requests: 0 })
  expect(render()).toContain('Find someone')
  const r = s.ask({ ...bag, deadline: 1020 })
  s.world.advance(1)
  expect(render()).toContain('gone home for the day')
  expect(render()).toContain('Restart the day')
  expect(render()).not.toContain('Ask for something else')
  expect(r.status).toBe('unfilled')
  expect(s.world.post({ ...bag, deadline: 1020 }).status).toBe('unfilled')
  expect(s.world.requests).toHaveLength(1)
  s.restart()
  expect(render()).toContain('Find someone')
})

it('rechecks the three-minute detour limit when the avenue closes', () => {
  const w = new World({ ...opening, requests: 0 })
  for (const p of w.people) p.helps = p.id === 110
  const r = w.post({ ...bag, to: 'canteen' })
  expect(r.match?.detour).toBe(3)
  expect(w.people[110].maxDetour).toBe(3)
  w.setClosed('avenue', true)
  expect(r.status).toBe('open')
  expect(r.match).toBeUndefined()
})

it('only offers coaching in courses passed in earlier years', () => {
  const w = new World(opening)
  for (const p of w.people) {
    expect(p.passedCourses).toBeInstanceOf(Array)
    for (const course of p.passedCourses) expect(course.year).toBeLessThan(p.year)
    for (const id of p.teaches) expect(p.passedCourses.map((c) => c.name)).toContain(topicById[id].course)
  }
})
