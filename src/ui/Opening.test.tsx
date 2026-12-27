import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import index from '../../index.html?raw'
import mobile from '../../mobile.html?raw'
import { HowItWorks } from './HowItWorks'

let s: typeof import('./store').store
let pages: () => string[]
const hint = 'Paused. Press play to run the day.'

beforeEach(async () => {
  vi.stubGlobal('window', { matchMedia: () => ({ matches: false }) })
  const ui = await import('./store')
  s = ui.store
  s.restart()
  s.setTab('Ask')
  vi.spyOn(ui, 'useStore').mockReturnValue(s)
  const { WebApp } = await import('../web/WebApp')
  const { MobileApp } = await import('../mobile/MobileApp')
  pages = () => [renderToStaticMarkup(<WebApp />), renderToStaticMarkup(<MobileApp />)]
})
afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

it('keeps fresh days at 10:15 until played and retires the hint', () => {
  s.frame(90)
  expect(s.world.now).toBe(615)
  for (const page of pages()) expect(page).toContain(hint)
  s.set('playing', true)
  s.frame(5)
  s.set('playing', false)
  expect(s.world.now).toBe(617)
  for (const page of pages()) expect(page).not.toContain(hint)
  s.restart()
  expect(s.running()).toBe(false)
  for (const page of pages()) expect(page).toContain(hint)
})

it('links both Ask footers to the real phones page', () => {
  for (const page of pages()) {
    expect(page.split('A simulated campus. Everyone here is made up.')[1])
      .toContain(`href="${import.meta.env.BASE_URL}live.html">Try it with real friends</a>`)
  }
})

it('promises a timetable fit on both pages, the phone intro and metadata', () => {
  const line = 'A student whose timetable fits walks with you and carries your bag, and still makes their own class.'
  const [web, phone] = pages()
  for (const page of [web, phone, index, mobile]) expect(page).toContain(line)
  expect(phone.split(line)).toHaveLength(3)
})

it('times Block C at Meera’s assisted pace with and without the ramp', async () => {
  const { PlaceCard } = await import('./PlaceCard')
  for (const minutes of [7, 9]) {
    expect(renderToStaticMarkup(<PlaceCard id="blockC" />)).toContain(`${minutes} minutes at Meera’s pace, no stairs`)
    s.setClosed('ramp', true)
  }
})

it('keeps the numbers without scripted thanks after helping Priya', async () => {
  const { Help } = await import('./Help')
  s.setTab('Help')
  s.startHelping()
  s.nextOffer()
  s.accept()
  s.skipTo(s.world.job()!.match!.end)
  const page = renderToStaticMarkup(<Help />)
  expect(page).toContain('You helped 1 person for 4 minutes.')
  expect(page).not.toMatch(/<q>|<blockquote>/)
})

it('leads with ordinary step-free walks and explains waiting and coaching', () => {
  const page = renderToStaticMarkup(<HowItWorks />)
  expect(page.split('Can you match them better?')[0]).toMatch(/ordinary step-free walks/i)
  expect(page).toMatch(/three minutes for each reply.*part of the gap/i)
  expect(page).toMatch(/setting also scales how many students offer coaching/i)
})
