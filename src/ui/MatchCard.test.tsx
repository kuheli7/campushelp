import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { World, type NewRequest } from '../engine/world'
import type { Request } from '../engine/types'

const bag: NewRequest = { kind: 'help', title: 'Carry my bag', from: 'library', to: 'blockC', deadline: 660, duration: 0, stepFree: true, womenOnly: false }
let s: typeof import('./store').store
let card: (r: Request) => string

beforeEach(async () => {
  vi.stubGlobal('window', { matchMedia: () => ({ matches: true }) })
  const ui = await import('./store')
  s = ui.store
  s.restart()
  s.set('playing', false)
  vi.spyOn(ui, 'useStore').mockReturnValue(s)
  const { MatchCard } = await import('./MatchCard')
  card = (r) => renderToStaticMarkup(<MatchCard r={r} />)
})
afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

it('distinguishes the two Imrans throughout the takeover card', () => {
  s.world = new World({ seed: 15, startAt: 615, withVolunteer: true })
  // Give the original three volunteers time to reach the earlier, buffered meeting.
  for (const p of s.world.people) {
    p.helps = [150, 198, 3].includes(p.id)
    if (!p.helps) continue
    p.busy.find((b) => b.start === 600)!.end = 647
    const seat = p.seats.find((b) => b.from === 650)!
    seat.from = 647
    if (p.id === 3) seat.place = 'blockB'
  }
  const r = s.ask(bag)
  expect(card(r)).toContain('Shreya is coming')
  s.cancelHelper(r.id)
  s.cancelHelper(r.id)
  const html = card(r)
  expect(html).toContain('Imran G. can’t come. Imran A. is taking over.')
  expect(html).toContain('Imran A. is coming')
  expect(html).toContain('Why Imran A.?')
})

it('names the bag walk cancelled for faster injury help', () => {
  const r = s.ask(bag)
  const name = s.world.people[r.match!.helperId].name.split(' ')[0]
  s.skipTo(r.match!.start - 1)
  s.set('playing', false)
  const hurt = s.ask({ ...bag, urgent: true, to: 'health', deadline: s.world.now + 45 })
  expect(card(hurt)).toContain(`Your bag walk with ${name} is cancelled so help can reach you sooner.`)
})

it('shows the building arrival target before class', () => {
  expect(card(s.ask(bag))).toMatch(/arrive by 10:57 am, three minutes before class/i)
})

it('explains why the library meeting waits for the helper', () => {
  const r = s.ask(bag)
  expect(card(r)).toMatch(/stay (?:in|at) the Library until 10:\d\d am.*(?:trip|walk|class)/i)
})
