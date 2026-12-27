import { describe, expect, it } from 'vitest'
import { csv } from './csv'
import { MINUTE } from './match'
import { CODE, createRoom, decisions, join, matchingPaused, OFFER, organiserChanges, type Walk } from './room'
import { MemoryTransport, timestamp } from './transport'

const start = Date.UTC(2026, 0, 5, 10)
const setup = { name: 'Walk', places: { s0: 'Library', s1: 'Block C' }, routes: { s0s1: { walk: 4, stepFree: 6 } } }
const schedule = { here: 's0', next: 's1', starts: start + 30 * MINUTE }

async function trial(withHelpers = true) {
  let now = start
  const db = new MemoryTransport(() => now)
  const { code } = await createRoom(db, setup)
  const read = async () => (await db.read(code))!
  const room = await read()
  const [a, b, asker] = withHelpers ? await Promise.all([
    join(db, code, room, 'Ravi', schedule), join(db, code, room, 'Meena', { ...schedule, next: 's0' }), join(db, code, room, 'Asha'),
  ]) : ['', '', await join(db, code, room, 'Asha')]
  const patch = (key: string, value: unknown = timestamp) => db.patch(code, { [key]: value })
  const walk: Walk = { asker, postedAt: start, from: 's0', to: 's1', deadline: start + 20 * MINUTE, stepFree: true, womenOnly: false }
  await patch('requests/test', walk)
  const signal = (person: string, key: string) => patch('requests/test/signals/' + person + '/' + key)
  const step = async (advance = 0) => {
    now += advance
    // A time jump here stands for an interval of continuous organiser activity.
    if (advance >= 10_000) await patch('heartbeatAt')
    const changes = decisions(await read(), now)
    if (Object.keys(changes).length) await db.patch(code, changes)
    return (await read()).requests!.test.decision!
  }
  return { db, code, a, b, read, patch, signal, step, walk, advance: (ms: number) => { now += ms } }
}

describe('one organiser and independent phones', () => {
  it('claims distinct slots concurrently, preserves the first room and notifies on close', async () => {
    const { db, code, read } = await trial()
    expect(code).toMatch(CODE)
    expect(await db.insert(code, '', setup)).toBe(false)
    const room = await read()
    expect(room.createdAt).toBe(start)
    expect(Object.keys(room.people!)).toHaveLength(3)
    for (let i = 3; i < 30; i++) await join(db, code, await read(), 'Test')
    await expect(join(db, code, await read(), 'Extra')).rejects.toThrow(/30/)
    const updates: unknown[] = []
    const stop = db.watch(code, data => updates.push(data))
    await db.remove(code)
    stop()
    expect(updates).toHaveLength(2)
    expect(updates.at(-1)).toBeNull()
  })
  it('offers in order, ignores a stale acceptance and keeps one match', async () => {
    const { step, a, b, signal } = await trial()
    expect(await step()).toMatchObject({ phase: 'offered', helper: a, extra: 2 })
    await signal(a, 'decline')
    expect(await step()).toMatchObject({ phase: 'offered', helper: b, passed: { [a]: 'decline' } })
    await Promise.all([signal(a, 'accept'), signal(b, 'accept')])
    expect(await step()).toMatchObject({ phase: 'walking', helper: b })
  })
  it('times out at 90 seconds while online and waits for a new volunteer', async () => {
    const { step, a, b, advance, signal } = await trial()
    await step()
    expect((await step(OFFER - 1)).helper).toBe(a)
    advance(1)
    await signal(a, 'accept')
    expect(await step()).toMatchObject({ helper: b, passed: { [a]: 'decline' } })
    expect(await step(OFFER)).toMatchObject({ phase: 'waiting', passed: { [b]: 'decline' } })
  })
  it('sends a heartbeat every ten seconds and holds an outstanding offer across a long outage', async () => {
    const { read, db, code, step, advance, a, signal } = await trial()
    expect((await read()).heartbeatAt).toBe(start)
    await step()
    expect(organiserChanges(await read(), start + 9999)).toEqual({})
    advance(10_000)
    await db.patch(code, organiserChanges(await read(), start + 10_000))
    expect((await read()).heartbeatAt).toBe(start + 10_000)
    expect(matchingPaused(await read(), start + 40_000)).toBe(false)
    expect(matchingPaused(await read(), start + 40_001)).toBe(true)
    advance(120_000)
    const back = start + 130_000
    expect(decisions(await read(), back)).toEqual({})
    await db.patch(code, organiserChanges(await read(), back))
    expect(matchingPaused(await read(), back)).toBe(false)
    expect((await read()).requests!.test.decision).toMatchObject({
      phase: 'offered', helper: a, meetAt: back, replyBy: back + 50_000,
    })
    expect(organiserChanges(await read(), back + 1)).toEqual({})
    advance(5000)
    await signal(a, 'accept')
    expect(await step()).toMatchObject({ phase: 'walking', helper: a })
  })
  it('does not extend real deadlines during an outage', async () => {
    const { read, db, code, step, advance } = await trial()
    await step()
    advance(12 * MINUTE)
    await db.patch(code, organiserChanges(await read(), start + 12 * MINUTE))
    expect((await read()).requests!.test.decision).toMatchObject({ phase: 'unfilled' })
  })
  it('handles pending replies and new volunteers on the first heartbeat after reconnecting', async () => {
    const { read, db, code, step, signal, advance, patch, walk, a, b } = await trial()
    await step()
    await signal(a, 'accept')
    advance(120_000)
    await patch('requests/second', { ...walk, asker: 'p3', postedAt: timestamp })
    await db.patch(code, organiserChanges(await read(), start + 120_000))
    const requests = (await read()).requests!
    expect(requests.test.decision).toMatchObject({ phase: 'walking', helper: a })
    expect(requests.second.decision).toMatchObject({ phase: 'offered', helper: b })
  })
  it('waits without rewriting each tick, then offers a new arrival the original request', async () => {
    const { step, read, db, code } = await trial(false)
    expect(await step()).toMatchObject({ phase: 'waiting' })
    expect(decisions(await read(), start + 1000)).toEqual({})
    const helper = await join(db, code, await read(), 'Lata', schedule)
    expect(await step(2000)).toMatchObject({ phase: 'offered', helper })
  })
  it('reconsiders a helper who updates their timetable or resumes', async () => {
    const { step, patch, a, b } = await trial()
    await patch('people/' + b + '/paused', true)
    await patch('people/' + a + '/schedule/starts', start + MINUTE)
    expect((await step()).phase).toBe('waiting')
    await patch('people/' + a + '/schedule', schedule)
    expect((await step()).helper).toBe(a)
    await patch('people/' + a + '/paused', true)
    expect((await step()).phase).toBe('waiting')
    await patch('people/' + a + '/paused', false)
    expect((await step()).helper).toBe(a)
  })
  it('only offers women-only requests to opted-in helpers and rechecks on acceptance', async () => {
    const { db, code, step, read, signal, patch } = await trial()
    expect((await read()).people!.p0.woman).toBe(false)
    await patch('requests/test/womenOnly', true)
    expect((await step()).phase).toBe('waiting')
    const helper = await join(db, code, await read(), 'Lata', schedule, true)
    expect((await read()).people![helper].woman).toBe(true)
    expect((await step()).helper).toBe(helper)
    await patch('people/' + helper + '/woman', false)
    await signal(helper, 'accept')
    expect((await step()).phase).toBe('waiting')
  })
  it('reoffers after a timetable correction without accepting a reply from the old offer', async () => {
    const { step, patch, signal, a, b, advance } = await trial()
    await patch('people/' + b + '/paused', true)
    await step()
    await signal(a, 'accept')
    await patch('people/' + a + '/schedule/starts', start + MINUTE)
    expect((await step()).phase).toBe('waiting')
    advance(1000)
    await patch('people/' + a + '/schedule', schedule)
    expect(await step()).toMatchObject({ phase: 'offered', helper: a })
    expect((await step()).phase).toBe('offered')
    await signal(a, 'accept')
    expect((await step()).phase).toBe('walking')
  })
  it('rechecks the class at acceptance and respects pause', async () => {
    const { step, signal, patch, a, b } = await trial()
    await patch('people/' + b + '/paused', true)
    await patch('people/' + a + '/schedule/starts', start + 6 * MINUTE)
    await step()
    await signal(a, 'accept')
    expect((await step(1)).phase).toBe('waiting')
  })
  it('replaces a cancelled helper immediately without counting a decline', async () => {
    const { step, signal, a, b, patch } = await trial()
    await step()
    await signal(a, 'accept')
    await step()
    await signal(a, 'cancel')
    expect(await step()).toMatchObject({ phase: 'offered', helper: b, lastCancel: a, passed: { [a]: 'cancel' } })
    await Promise.all([signal(b, 'accept'), patch('requests/test/withdrawn')])
    expect((await step()).phase).toBe('cancelled')
  })
  it('reserves a helper only once across requests', async () => {
    const { step, read, patch, walk } = await trial()
    await patch('requests/second', { ...walk, asker: 'p3' })
    const d = await step()
    expect((await read()).requests!.second.decision!.helper).not.toBe(d.helper)
  })
  it('waits through the last possible start, allows the three-minute buffer and leaves missing data blank', async () => {
    const { step, read, patch, a, b } = await trial()
    for (const id of [a, b]) await patch('people/' + id + '/schedule/starts', start + MINUTE)
    expect((await step(11 * MINUTE)).phase).toBe('waiting')
    expect((await step(1)).phase).toBe('unfilled')
    expect(csv(await read()).split('\r\n')[1]).toBe('0,20,yes,2,0,no,,,,,,,,no,,6,,,,,')
  })
  it('ignores premature arrivals and never carries a meeting over to a replacement', async () => {
    const { step, signal, advance, a, b } = await trial()
    await step()
    await signal(a, 'accept')
    await step()
    await signal(a, 'askerHere')
    await signal(a, 'askerArrived')
    await signal(a, 'helperArrived')
    expect((await step()).phase).toBe('walking')
    advance(1000)
    await signal(a, 'helperHere')
    expect(await step()).toMatchObject({ phase: 'walking', metAt: start + 1000 })
    await signal(a, 'cancel')
    expect((await step()).metAt).toBeUndefined()
    await signal(b, 'accept')
    await step()
    await signal(b, 'helperArrived')
    expect((await step()).phase).toBe('walking')
  })
  it('exports relative minutes and omits unapproved comments independently for each writer', async () => {
    const { read, patch } = await trial()
    await patch('requests/test/answers/helper', { done: true, comment: 'Unshared' })
    await patch('requests/test/answers/asker', { done: true, share: true, comment: 'Thanks Meena' })
    const log = csv(await read())
    expect(log).not.toMatch(/Unshared|Meena|utc|2026/i)
    expect(log).toContain('Thanks [name]')
    expect(log).toContain('\r\n0,20,')
  })
  it('leaves completion blank until both meet and both confirm, even if an arrival is recorded too early', async () => {
    const { step, signal, read, advance, a } = await trial()
    await step()
    await signal(a, 'accept')
    await step()
    await signal(a, 'helperHere')
    await signal(a, 'askerArrived')
    advance(5000)
    await signal(a, 'askerHere')
    await signal(a, 'helperArrived')
    expect((await step()).phase).toBe('walking')
    const [, row] = csv(await read()).split('\r\n')
    expect(row.split(',').slice(11, 17)).toEqual(['', '0.08', 'no', '', '6', ''])
    advance(5000)
    await signal(a, 'askerArrived')
    expect((await step()).phase).toBe('arrived')
  })
  it('records each meeting and arrival time and both answers in one row with names removed', async () => {
    const { step, read, signal, patch, advance, a, b } = await trial()
    await step()
    await signal(a, 'decline')
    await step(MINUTE / 2)
    await signal(b, 'accept')
    await step()
    await signal(b, 'askerHere')
    expect((await step()).metAt).toBeUndefined()
    await step(MINUTE)
    await signal(b, 'helperHere')
    expect((await step()).metAt).toBe(start + MINUTE * 1.5)
    await step(MINUTE * 6)
    await signal(b, 'helperArrived')
    expect((await step()).phase).toBe('walking')
    expect(csv(await read()).split('\r\n')[1]).toContain(',7.5,no,,6,')
    advance(6000)
    await signal(b, 'askerArrived')
    expect(await step()).toMatchObject({ phase: 'arrived', arrivedAt: start + 7.6 * MINUTE })
    await Promise.all([
      patch('requests/test/answers/helper', { done: true, use: 'Maybe', comment: '=2+3', share: true }),
      patch('requests/test/answers/asker', { done: true, use: 'Yes', comment: 'Thanks, "Meena"', share: true }),
    ])
    const log = csv(await read())
    expect(log).not.toMatch(/Asha|Ravi|Meena/)
    expect(log.split('\r\n')).toEqual([
      'posted_min,deadline_min,step_free,helpers_checked,offers_declined,matched,matched_min,minutes_to_match,minutes_to_meeting,asker_here_min,helper_here_min,asker_arrived_min,helper_arrived_min,arrived,minutes_early,estimated_walk_min,actual_walk_min,asker_use,asker_comment,helper_use,helper_comment',
      `0,20,yes,2,1,yes,0.5,0.5,1.5,0.5,1.5,7.6,7.5,yes,12.4,6,6.1,Yes,"Thanks, ""[name]""",Maybe,'=2+3`, '',
    ])
  })
})
