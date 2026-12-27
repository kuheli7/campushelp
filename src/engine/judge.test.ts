import { expect, it } from 'vitest'
import readme from '../../README.md?raw'
import devpost from '../../docs/devpost.md?raw'
import { runDay, STRATEGIES } from './bench'
import { PLACES } from './campus'
import { ME } from './people'
import { makePuzzle, PUZZLE_SEEDS } from './puzzle'
import { World, type NewRequest } from './world'

const opening = { seed: 15, startAt: 615, withVolunteer: true }

it('keeps displaced bookings in the Proof denominator for every method', () => {
  expect(STRATEGIES.map((s) => runDay(1018, s, 0.1, 60).total)).toEqual([60, 60, 60, 60])
}, 30_000)

it.each([['README', readme], ['Devpost', devpost]])('%s describes the matching limits and browser-only notes', (_, page) => {
  expect(page).toMatch(/one open request per (student|person)/i)
  expect(page).toMatch(/waiting for a volunteer’s reply/i)
  expect(page).toMatch(/ordinary bookings/i)
  expect(page).toMatch(/pretend credits.*this browser/i)
  expect(page).toMatch(/nothing (moves|passes|is transferred) between students/i)
  expect(page).toMatch(/\d+ (?:out of|in) 100.*nearest person/i)
  expect(page).toMatch(/within one percentage point/i)
})

it('names all four methods and Meera’s fixed route setting on Devpost', () => {
  expect(devpost).toMatch(/ask the nearest person.*closest available.*greedy.*same costs.*CampusHelp/i)
  expect(devpost).toMatch(/always.*step-free/i)
})

const bag: NewRequest = { kind: 'help', title: 'Carry my bag', from: 'library', to: 'blockC', deadline: 660, duration: 0, stepFree: true, womenOnly: false }

// Count moving minutes from actual positions. Sample inside each minute to include
// the walk from the gate and the last minute before someone goes home.
function walking(w: World, id: number, until: number) {
  let total = 0
  for (let t = w.now; t < until; t++) {
    const a = w.positionOf(id, t + 0.25)
    const b = w.positionOf(id, t + 0.75)
    if (a && b && (a.x !== b.x || a.z !== b.z)) total++
  }
  return total
}

it('counts Ishita’s actual extra walk to Block A', () => {
  const before = new World(opening)
  const after = new World(opening)
  // Isolate the original volunteer even if a cheaper option wins the full round.
  for (const p of after.people) p.helps = p.name === 'Ishita A.' && p.id === 214
  const m = after.post({ ...bag, to: 'blockA' }).match!
  expect(after.people[m.helperId].name).toBe('Ishita A.')
  expect(walking(before, m.helperId, 660)).toBe(5)
  expect(walking(after, m.helperId, 660) - 5).toBe(m.detour)
})

it('counts the scheduled walk after the ramp reopens', () => {
  const options = { ...opening, seed: 7, requests: 0 }
  const before = new World(options)
  const after = new World(options)
  after.setClosed('ramp', true)
  const r = after.post(bag)
  after.setClosed('ramp', false)
  const { helperId, nextStart, detour } = r.match!
  expect(walking(after, helperId, nextStart) - walking(before, helperId, nextStart)).toBe(detour)
})

it('distinguishes askers and helpers with the same first name on puzzle cards', () => {
  for (const seed of PUZZLE_SEEDS) {
    const p = makePuzzle(seed)!
    const names = [...p.rows.map((row) => row.name), ...Object.values(p.names)]
    expect(new Set(names).size).toBe(names.length)
  }
})

it('tracks simulated extra walking within one minute across seeded requests', () => {
  let checked = 0
  const errors = []
  for (let seed = 1; seed <= 12; seed++) {
    const options = { ...opening, seed, requests: 0 }
    const before = new World(options)
    const after = new World(options)
    const requests: NewRequest[] = PLACES.filter((p) => p.id !== 'library').map((p) => ({ ...bag, to: p.id }))
    requests.push({ ...bag, kind: 'coaching', duration: 30, deadline: 900, topicId: 'recursion' })
    for (const request of requests) {
      const r = after.post(request)
      if (r.match) {
        const { helperId, nextStart, detour } = r.match
        const extra = walking(after, helperId, nextStart) - walking(before, helperId, nextStart)
        if (Math.abs(detour - extra) > 1) errors.push({ seed, helperId, to: request.to, detour, extra })
        checked++
      }
      after.withdraw(r.id)
    }
  }
  expect(checked).toBeGreaterThan(80)
  expect(errors.slice(0, 5)).toEqual([])
}, 30_000)

it('only stages one sports injury per day', () => {
  for (let day = 0; day < 2; day++) {
    const w = new World(opening)
    w.setHelping(true)
    expect(w.stageInjury()).toBe(true)
    w.setHelping(false)
    w.setHelping(true)
    expect(w.stageInjury()).toBe(false)
  }
})

it.each([649, 652])('gets the same injury pickup with or without a bag walk at minute %i', (at) => {
  const w = new World(opening)
  const ordinary = w.post(bag)
  const other = new World(opening)
  expect(ordinary.status).toBe('matched')
  const hurt = { ...bag, to: 'health' as const, urgent: true, deadline: at + 45 }
  w.advance(at - w.now)
  other.advance(at - other.now)
  const expected = other.post(hurt).match!
  const actual = w.post(hurt).match!
  expect(expected.start).toBe(at + 1)
  expect(actual).toMatchObject({ start: expected.start, helperId: expected.helperId })
  expect(w.requests).not.toContain(ordinary)
  expect(w.people.some((p) => p.busy.some((b) => b.jobId === ordinary.id))).toBe(false)
  expect(w.people[ME].busy.some((b) => b.jobId !== undefined)).toBe(true)
})

it('keeps later coaching when it does not delay an injury pickup', () => {
  const w = new World(opening)
  const later = w.post({ ...bag, kind: 'coaching', topicId: 'recursion', startAt: 720, duration: 30, deadline: 750 })
  expect(w.post({ ...bag, urgent: true, to: 'health' }).match?.start).toBe(616)
  expect(w.requests).toContain(later)
  expect(later.match?.start).toBe(720)
})

it('leaves three minutes at the building before the bag deadline', () => {
  const w = new World(opening)
  const r = w.post(bag)
  expect(r.match!.end).toBeLessThanOrEqual(657)
  w.cancelHelper(r.id)
  if (r.match) expect(r.match.end).toBeLessThanOrEqual(657)
})

it('honours an exact coaching start even when an earlier slot is cheaper', () => {
  const w = new World(opening)
  const lesson = { ...bag, kind: 'coaching' as const, topicId: 'recursion', startAt: 720, duration: 30, deadline: 750 }
  expect(w.post(lesson).match).toMatchObject({ start: 720, end: 750 })
})
