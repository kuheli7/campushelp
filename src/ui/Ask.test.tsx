import { Children, isValidElement, type ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { parseRequest } from '../engine/parse'
import { ME } from '../engine/people'

let s: typeof import('./store').store
let Ask: typeof import('./Ask').Ask

beforeEach(async () => {
  vi.stubGlobal('window', { matchMedia: () => ({ matches: true }) })
  const ui = await import('./store')
  s = ui.store
  s.restart()
  s.set('playing', false)
  vi.spyOn(ui, 'useStore').mockReturnValue(s)
  Ask = (await import('./Ask')).Ask
})
afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

// Drive the real form handlers without a browser. Reset the hook cursor on each render.
function composer(text = '') {
  const state: unknown[] = []
  let cursor = 0
  function render() {
    cursor = 0
    const view = Ask()
    return typeof view.type === 'function' ? view.type(view.props) : view
  }
  useState.mockImplementation((initial: unknown) => {
    const i = cursor++
    if (i === state.length) state.push(initial)
    return [state[i], (value: unknown) => { state[i] = typeof value === 'function' ? value(state[i]) : value }]
  })
  function click(label: string) {
    function visit(node: ReactNode): boolean {
      if (!isValidElement<{ children?: ReactNode; onClick?: () => void }>(node)) return false
      if (node.props.children === label && node.props.onClick) { node.props.onClick(); return true }
      return Children.toArray(node.props.children).some(visit)
    }
    expect(visit(render())).toBe(true)
  }
  const field = () => render().props.children[1].props
  const type = (value: string) => field().onChange({ target: { value } })
  if (text) type(text)
  return {
    click, type,
    text: () => field().value as string,
    submit: () => render().props.onSubmit({ preventDefault() {} }),
    html: () => renderToStaticMarkup(render()),
  }
}

const useState = vi.hoisted(() => vi.fn())
vi.mock('react', async (original) => ({ ...await original<typeof import('react')>(), useState, useEffect: () => {} }))

it.each(['Carry my bag to class', 'Walk me to class, no stairs'])('uses Meera’s next class and a future time after her last class for “%s”', (label) => {
  for (const [at, to, by] of [[615, 'blockC', 660], [661, 'labs', 840], [712, 'labs', 840]] as const) {
    s.world.advance(at - s.world.now)
    const form = composer()
    form.click(label)
    expect(parseRequest(form.text(), at)).toMatchObject({ kind: 'help', stepFree: true, urgent: false, to, by, from: s.world.placeOf(ME) ?? 'commons', tooLate: false })
  }
  s.world.advance(901 - s.world.now)
  const form = composer()
  form.click(label)
  const draft = parseRequest(form.text(), 901)
  expect(draft.to).toBe('gate')
  expect(draft.by).toBeGreaterThan(901)
  expect(draft.by).toBeLessThanOrEqual(946)
})

it('shows a start time and flags Meera’s 2 pm class', () => {
  const form = composer('Explain recursion at 2pm.')
  expect(form.html()).toContain('Start at')
  form.submit()
  expect(form.html()).toMatch(/role="alert".*class/)
  expect(s.focused()).toBeUndefined()
})

it('books the requested coaching time when Meera is free', () => {
  composer('Explain recursion at 12 pm.').submit()
  expect(s.focused()?.match).toMatchObject({ start: 720, end: 750 })
})

it('allows time to finish the last class before heading to the gate', () => {
  s.world.advance(841 - s.world.now)
  const form = composer()
  form.click('Carry my bag to class')
  const draft = parseRequest(form.text(), 841)
  expect(draft.to).toBe('gate')
  expect(draft.by).toBeGreaterThan(890)
  form.submit()
  expect(s.focused()?.kind).toBe('help')
})

it('stops a short coaching deadline before searching', () => {
  const form = composer('Explain recursion by 10:30.')
  form.submit()
  expect(s.focused()).toBeUndefined()
  expect(form.html()).toMatch(/30-minute session.*10:30 am.*later/i)
})

it('checks walking time and the arrival buffer before searching', () => {
  const form = composer('Walk me from the library to Block C by 10:25.')
  form.submit()
  expect(s.focused()).toBeUndefined()
  expect(form.html()).toMatch(/7 minutes.*later/i)
})

it('keeps the request editable and directs requests for notes to the class group', () => {
  const form = composer('Notes on machine learning.')
  form.submit()
  expect(form.html()).toContain('CampusHelp is for getting to class. For notes, try your class group.')
  expect(form.text()).toBe('Notes on machine learning.')
  expect(s.focused()).toBeUndefined()
  form.type('Walk me to Block C')
  form.submit()
  expect(s.focused()?.kind).toBe('help')
})

it('restores a walk draft after coaching and can book the example topic', () => {
  const form = composer('Carry my bag to Block C')
  form.click('Need a topic explained instead?')
  expect(form.text()).toContain('transitive dependency')
  expect(form.html()).toContain('Finish by')
  form.click('Back to a walk')
  expect(form.text()).toBe('Carry my bag to Block C')
  form.click('Need a topic explained instead?')
  form.submit()
  expect(s.focused()).toMatchObject({ kind: 'coaching', topicId: 'normal', status: 'matched' })
})

it('prioritises typed injuries even when editing a coaching example', () => {
  const form = composer()
  form.click('Need a topic explained instead?')
  form.type('I twisted my ankle')
  expect(form.html()).toContain('call an ambulance first')
  form.submit()
  expect(s.focused()).toMatchObject({ kind: 'help', urgent: true, to: 'health', status: 'matched' })
})

it.each(['Carry me to Block C', 'Can someone lift me'])('offers a walk instead of posting “%s”', (text) => {
  const form = composer(text)
  form.submit()
  expect(s.focused()).toBeUndefined()
  expect(form.html()).toMatch(/walk with you.*carry your things.*never lift or carry people/i)
  form.click('Walk with me')
  expect(form.text()).toMatch(/walk with me/i)
  form.submit()
  expect(s.focused()?.kind).toBe('help')
})
