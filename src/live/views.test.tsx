import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { createRoom, join, organiserChanges } from './room'
import { MemoryTransport } from './transport'

beforeEach(() => {
  vi.stubGlobal('location', new URL('https://example.test/live.html'))
  vi.stubEnv('VITE_LIVE_DB_URL', '')
})
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs() })

it('opens directly on a two-window invitation without a database', async () => {
  const { App } = await import('./App')
  const view = renderToStaticMarkup(<App />)
  expect(view).toContain('This page connects real phones once a room database is set up.')
  expect(view).toContain('live.html?local=1')
  expect(view).not.toMatch(/role="alert"|Checking for live rooms/)
})

it('shows just the relevant walk and reveals a helper name only after acceptance', async () => {
  const { Participant } = await import('./Participant')
  const now = Date.now()
  const db = new MemoryTransport(() => now)
  const { code } = await createRoom(db, {
    name: 'Trial', places: { s0: 'Library', s1: 'Hall' }, routes: { s0s1: { walk: 4, stepFree: 4 } },
  })
  const read = async () => (await db.read(code))!
  const schedule = { here: 's0', next: 's1', starts: now + 1800000 }
  const asker = await join(db, code, await read(), 'Asha')
  const other = await join(db, code, await read(), 'Mala')
  const helper = await join(db, code, await read(), 'Meena', schedule, true)
  const walk = { from: 's0', to: 's1', postedAt: now, deadline: now + 900000, womenOnly: false, stepFree: false }
  await db.patch(code, {
    'requests/one': { ...walk, asker }, 'requests/two': { ...walk, asker: other, womenOnly: true, stepFree: true },
  })
  const view = async (id: string) => renderToStaticMarkup(<Participant room={await read()} id={id} now={now} change={vi.fn()} />)
  await db.patch(code, organiserChanges(await read(), now))
  expect(await view(asker)).not.toMatch(/Meena|Mala|No stairs|Women helpers only/)
  expect(await view(helper)).toContain('Asha')
  expect(await view(helper)).not.toMatch(/Mala|No stairs|Women helpers only/)
  expect(await view(other)).not.toMatch(/Asha|Meena/)
  const held = renderToStaticMarkup(<Participant room={await read()} id={helper} now={now + 31000} change={vi.fn()} />)
  expect(held).toContain('on hold')
  expect(held).not.toMatch(/Meet \d|still make your|Accept|seconds left/)
  await db.patch(code, { [`requests/one/signals/${helper}/accept`]: now })
  await db.patch(code, organiserChanges(await read(), now))
  expect(await view(asker)).toContain('Meena')
  expect(await view(asker)).not.toMatch(/Mala|Next class|Trial log/)
  expect(await view(helper)).not.toContain('Mala')
})
