import { afterEach, describe, expect, it, vi } from 'vitest'
import { FirebaseTransport, LocalTransport, streamEvent, timestamp } from './transport'
import type { Room } from './room'

// Recorded wire-format examples. The first put replaces the root of a new subscription.
const initial = '{"path":"/","data":{"name":"Campus","createdAt":1700000000000,"owner":"ABCDEFGHJKLMNPQR","places":{"s0":"Library","s1":"Block C"},"routes":{"s0s1":{"walk":4}}}}'
const join = '{"path":"/people/p0","data":{"name":"Anu","paused":false}}'
const pause = '{"path":"/people/p0","data":{"paused":true}}'
const multi = '{"path":"/","data":{"people/p0/paused":false,"people/p1":{"name":"Dev"}}}'
const leave = '{"path":"/people/p1","data":null}'

afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers() })

it('preserves separate local writes when two windows see the same older snapshot', async () => {
  const store: Record<string, string> = {}
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => store[key] ?? null,
    setItem: (key: string, value: string) => { store[key] = value },
    removeItem: (key: string) => { delete store[key] },
  })
  vi.stubGlobal('navigator', { locks: { request: (_key: string, fn: () => unknown) => Promise.resolve(fn()) } })
  const db = new LocalTransport()
  try {
    await db.insert('WALK', '', { ...JSON.parse(initial).data, createdAt: timestamp })
    // Leave the localStorage key list at its old value throughout both patches.
    await db.patch('WALK', { 'requests/trip/answers/helper': { done: true, use: 'Yes' } })
    await db.patch('WALK', { 'requests/trip/answers/asker': { done: true, use: 'Maybe' } })
    Object.assign(localStorage, store)
    const room = await db.read('WALK')
    expect(room?.requests?.trip.answers).toEqual({ helper: { done: true, use: 'Yes' }, asker: { done: true, use: 'Maybe' } })
    await db.remove('WALK')
    expect(store).toEqual({})
  } finally {
    db.close()
  }
})

describe('Firebase REST stream', () => {
  it('replays a snapshot, puts, nested and multi-path patches, keep-alive and deletes', () => {
    const room = streamEvent(null, 'put', initial)
    const one = streamEvent(room, 'put', join)
    const two = streamEvent(one, 'patch', pause)
    expect(two?.people?.p0).toEqual({ name: 'Anu', paused: true })
    expect(one?.people?.p0.paused).toBe(false)
    const three = streamEvent(two, 'patch', multi)
    expect(three?.people).toEqual({ p0: { name: 'Anu', paused: false }, p1: { name: 'Dev' } })
    expect(streamEvent(three, 'keep-alive', 'null')).toBe(three)
    expect(streamEvent(three, 'put', leave)).toEqual(one)
    expect(streamEvent(one, 'put', '{"path":"/","data":null}')).toBeNull()
  })
  it.each(['cancel', 'auth_revoked', 'error'])('reconnects on %s and stops when unmounted', type => {
    vi.useFakeTimers()
    const sources: Source[] = []
    class Source extends EventTarget {
      onerror = () => {}
      readyState = 1
      static CLOSED = 2
      close() { this.readyState = 2 }
      constructor() { super(); sources.push(this) }
    }
    vi.stubGlobal('EventSource', Source)
    vi.stubGlobal('window', new EventTarget())
    vi.stubGlobal('document', new EventTarget())
    const db = new FirebaseTransport('https://trial.example.test/')
    const seen: (Room | null)[] = []
    const lost = vi.fn()
    const stop = db.watch('WALK', room => seen.push(room), lost)
    sources[0].dispatchEvent(new MessageEvent('put', { data: initial }))
    if (type === 'error') sources[0].onerror()
    else sources[0].dispatchEvent(new MessageEvent(type, { data: 'null' }))
    expect(lost).toHaveBeenCalledOnce()
    expect(sources[0].readyState).toBe(2)
    vi.advanceTimersByTime(1000)
    sources[1].dispatchEvent(new MessageEvent('put', { data: initial }))
    expect(seen).toHaveLength(2)
    stop()
    vi.advanceTimersByTime(100000)
    expect(sources).toHaveLength(2)
  })
  it('uses conditional PUT, server time, per-field PATCH and DELETE', async () => {
    const send = vi.fn().mockResolvedValue(new Response('true'))
    vi.stubGlobal('fetch', send)
    const db = new FirebaseTransport('https://trial.example.test/')
    await db.insert('WALK', '', { createdAt: timestamp })
    expect(send).toHaveBeenCalledWith('https://trial.example.test/rooms/WALK.json', expect.objectContaining({
      headers: { 'if-match': 'null_etag' }, method: 'PUT', body: '{"createdAt":{".sv":"timestamp"}}',
    }))
    send.mockResolvedValueOnce(new Response('null', { status: 412 }))
    expect(await db.insert('WALK', 'people/p0', { name: 'Anu' })).toBe(false)
    await db.patch('WALK', { 'people/p0/paused': true })
    await db.remove('WALK')
    expect(send.mock.calls.map(call => call[1].method)).toEqual(['PUT', 'PUT', 'PATCH', 'DELETE'])
  })
})
