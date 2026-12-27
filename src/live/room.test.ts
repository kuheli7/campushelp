import { describe, expect, it } from 'vitest'
import { csv } from './csv'
import { MINUTE } from './match'
import { CODE, createRoom, decisions, join, NOBODY, OFFER, type Walk } from './room'
import { MemoryTransport, timestamp } from './transport'

const start = Date.UTC(2026, 0, 5, 10)
const setup = { name: 'Walk', places: { s0: 'Library', s1: 'Block C' }, routes: { s0s1: { walk: 4, stepFree: 6 } } }
const schedule = { here: 's0', next: 's1', starts: start + 30 * MINUTE }

async function trial() {
  let now = start
  const db = new MemoryTransport(() => now)
  const { code } = await createRoom(db, setup)
  const read = async () => (await db.read(code))!
  const room = await read()
  const [a, b, asker] = await Promise.all([
    join(db, code, room, 'Ravi', schedule), join(db, code, room, 'Meena', { ...schedule, next: 's0' }), join(db, code, room, 'Asha'),
  ])
  const patch = (key: string, value: unknown = timestamp) => db.patch(code, { [key]: value })
  const walk: Walk = { asker, postedAt: start, from: 's0', to: 's1', deadline: start + 20 * MINUTE, stepFree: true }
  await patch('requests/test', walk)
  const signal = (person: string, key: string) => patch('requests/test/signals/' + person + '/' + key)
  const step = async (advance = 0) => {
    now += advance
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
  it('times out at 90 seconds, including after sleep', async () => {
    const { step, a, b, advance, signal } = await trial()
    await step()
    expect((await step(OFFER - 1)).helper).toBe(a)
    advance(1)
    await signal(a, 'accept')
    expect(await step()).toMatchObject({ helper: b, passed: { [a]: 'decline' } })
    expect(await step(OFFER)).toMatchObject({ phase: 'unfilled', passed: { [b]: 'decline' } })
  })
  it('rechecks the class at acceptance and respects pause', async () => {
    const { step, signal, patch, a, b } = await trial()
    await patch('people/' + b + '/paused', true)
    await patch('people/' + a + '/schedule/starts', start + 6 * MINUTE)
    await step()
    await signal(a, 'accept')
    expect((await step(1)).phase).toBe('unfilled')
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
  it('says nobody can help and leaves missing times and answers blank', async () => {
    const { step, read, patch, a, b } = await trial()
    for (const id of [a, b]) await patch('people/' + id + '/schedule/starts', start + MINUTE)
    expect((await step()).phase).toBe('unfilled')
    expect(NOBODY).toBe('Nobody in the room can make it in time.')
    expect(csv(await read()).split('\r\n')[1]).toMatch(/,yes,2,0,no,,,no,,,,,$/)
  })
  it('records actual meeting, arrival and both independent answers in one anonymous row', async () => {
    const { step, read, signal, patch, advance, a, b } = await trial()
    await step()
    await signal(a, 'decline')
    await step()
    advance(MINUTE / 2)
    await signal(b, 'accept')
    await step()
    await signal(b, 'askerHere')
    expect((await step()).metAt).toBeUndefined()
    advance(MINUTE)
    await signal(b, 'helperHere')
    expect((await step()).metAt).toBe(start + MINUTE * 1.5)
    advance(MINUTE * 6)
    await signal(b, 'helperArrived')
    expect((await step()).phase).toBe('arrived')
    await Promise.all([
      patch('requests/test/answers/helper', { done: true, use: 'Maybe', comment: '=2+3' }),
      patch('requests/test/answers/asker', { done: true, use: 'Yes', comment: 'Thanks, "Meena"' }),
    ])
    const log = csv(await read())
    expect(log).not.toMatch(/Asha|Ravi|Meena/)
    expect(log.split('\r\n')).toEqual([
      'posted_utc,deadline_utc,step_free,helpers_checked,offers_declined,matched,minutes_to_match,minutes_to_meeting,arrived,minutes_early,asker_use,asker_comment,helper_use,helper_comment',
      `2026-01-05T10:00:00.000Z,2026-01-05T10:20:00.000Z,yes,2,1,yes,0.5,1.5,yes,12.5,Yes,"Thanks, ""[name]""",Maybe,'=2+3`, '',
    ])
  })
})
