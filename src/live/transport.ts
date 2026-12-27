import type { Room } from './room'

export const timestamp = { '.sv': 'timestamp' } as const
type Update = Record<string, unknown>
type Receive = (room: Room | null) => void

export interface Transport {
  read(code: string): Promise<Room | null>
  insert(code: string, path: string, value: unknown): Promise<boolean>
  patch(code: string, changes: Update): Promise<void>
  remove(code: string): Promise<void>
  watch(code: string, receive: Receive, disconnected: () => void): () => void
}

// Firebase sends replacement subtrees and shallow patches. Multi-location patches
// can also contain slash-separated keys. A null value deletes that child.
function replace(root: Room | null, path: string, value: unknown) {
  const keys = path.split('/').filter(Boolean)
  if (!keys.length) return value as Room | null
  const copy = structuredClone(root ?? {}) as Record<string, unknown>
  let parent = copy
  for (const key of keys.slice(0, -1)) {
    if (!Object.hasOwn(parent, key)) parent[key] = {}
    parent = parent[key] as Record<string, unknown>
  }
  const key = keys[keys.length - 1]
  if (value === null) delete parent[key]
  else Object.defineProperty(parent, key, { value, enumerable: true, writable: true, configurable: true })
  return copy as Room
}

export function streamEvent(room: Room | null, event: string, raw: string) {
  if (event === 'keep-alive') return room
  if (event === 'cancel' || event === 'auth_revoked') throw new Error('Room stream closed.')
  const { path, data } = JSON.parse(raw)
  if (event === 'put') return replace(room, path, data)
  if (event !== 'patch' || !data) throw new Error('Invalid room update.')
  let next = room
  for (const [key, value] of Object.entries(data)) next = replace(next, path + '/' + key, value)
  return next
}

export class FirebaseTransport implements Transport {
  private url: string
  constructor(database: string) {
    const url = new URL(database)
    if (url.protocol !== 'https:' || url.pathname !== '/' || url.search || url.hash)
      throw new Error('Use the root URL of the database.')
    this.url = url.origin + '/rooms/'
  }

  private async send(code: string, method: string, path = '', value?: unknown) {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), 12_000)
    try {
      const response = await fetch(this.url + code + (path ? '/' + path : '') + '.json', {
        method, signal: controller.signal, cache: 'no-store',
        headers: method === 'PUT' ? { 'if-match': 'null_etag' } : {},
        body: JSON.stringify(value),
      })
      if (response.status === 412 && method === 'PUT') return false
      if (!response.ok) throw new Error('Couldn’t reach this room. Check the connection and room code.')
      return method === 'GET' ? await response.json() : true
    } finally {
      clearTimeout(timer)
    }
  }

  read(code: string): Promise<Room | null> { return this.send(code, 'GET') }
  insert(code: string, path: string, value: unknown): Promise<boolean> { return this.send(code, 'PUT', path, value) }
  async patch(code: string, changes: Update) { await this.send(code, 'PATCH', '', changes) }
  async remove(code: string) { await this.send(code, 'DELETE') }

  watch(code: string, receive: Receive, disconnected: () => void) {
    let source: EventSource
    let timer: ReturnType<typeof setTimeout>
    let backoff = 1000
    const reconnect = () => {
      clearTimeout(timer)
      source?.close()
      disconnected()
      timer = setTimeout(connect, backoff)
      backoff = Math.min(15_000, backoff * 2)
    }
    function arm() {
      clearTimeout(timer)
      timer = setTimeout(reconnect, 65_000)
    }
    const connect = () => {
      clearTimeout(timer)
      source?.close()
      let room: Room | null = null
      const current = new EventSource(this.url + code + '.json')
      source = current
      timer = setTimeout(reconnect, 15_000)
      current.onerror = reconnect
      for (const type of ['put', 'patch', 'keep-alive', 'cancel', 'auth_revoked']) {
        current.addEventListener(type, e => {
          if (source !== current || current.readyState === EventSource.CLOSED) return
          try {
            room = streamEvent(room, type, (e as MessageEvent).data)
            arm()
            backoff = 1000
            if (type !== 'keep-alive') receive(room)
          } catch {
            reconnect()
          }
        })
      }
    }
    const resume = () => {
      if (!document.hidden) {
        disconnected()
        connect()
      }
    }
    document.addEventListener('visibilitychange', resume)
    window.addEventListener('online', resume)
    window.addEventListener('pageshow', resume)
    connect()
    return () => {
      clearTimeout(timer)
      source.close()
      document.removeEventListener('visibilitychange', resume)
      window.removeEventListener('online', resume)
      window.removeEventListener('pageshow', resume)
    }
  }
}

// Use the same patch semantics and resolve server timestamps in the two offline transports.
export class MemoryTransport implements Transport {
  private rooms = new Map<string, Room>()
  private listeners = new Map<string, Set<Receive>>()
  private clock: () => number

  constructor(clock = Date.now) { this.clock = clock }
  protected load(code: string): Room | null { return this.rooms.get(code) ?? null }
  protected save(code: string, room: Room | null, _changes: Update) {
    if (room) this.rooms.set(code, room)
    else this.rooms.delete(code)
  }
  protected notify(code: string) {
    for (const listener of this.listeners.get(code) ?? []) listener(this.load(code))
  }
  protected async locked<T>(_code: string, update: () => T) { return update() }
  async read(code: string) { return this.load(code) }
  watch(code: string, receive: Receive, _disconnected?: () => void) {
    const listeners = this.listeners.get(code) ?? new Set()
    this.listeners.set(code, listeners)
    listeners.add(receive)
    receive(this.load(code))
    return () => { listeners.delete(receive) }
  }
  private write(code: string, changes: Update, insert = false) {
    return this.locked(code, () => {
      const room = this.load(code)
      if (!room && !Object.hasOwn(changes, '')) throw new Error('This room has closed.')
      if (insert) {
        const path = Object.keys(changes)[0]
        if (path ? room?.people?.[path.split('/')[1]] : room) return false
      }
      const now = this.clock()
      const raw = JSON.stringify({ path: '/', data: changes }, (_, x) => x?.['.sv'] === 'timestamp' ? now : x)
      const next = streamEvent(room, 'patch', raw)
      this.save(code, next, JSON.parse(raw).data)
      this.notify(code)
      return true
    })
  }
  insert(code: string, path: string, value: unknown) { return this.write(code, { [path]: value }, true) }
  async patch(code: string, changes: Update) { await this.write(code, changes) }
  async remove(code: string) { await this.write(code, { '': null }) }
}

const prefix = 'campushelp:local:room:'

export class LocalTransport extends MemoryTransport {
  private channel = new BroadcastChannel('campushelp-local')
  constructor() {
    super()
    this.channel.onmessage = event => this.notify(event.data)
    for (const key of Object.keys(localStorage)) {
      if (key.startsWith(prefix) && key.length === prefix.length + 4) this.load(key.slice(prefix.length))
    }
  }
  protected override locked<T>(code: string, update: () => T): Promise<T> {
    return navigator.locks.request(prefix + code, update)
  }
  protected override load(code: string) {
    const root = prefix + code
    const stored = localStorage.getItem(root)
    if (!stored) return null
    const room: Room = JSON.parse(stored)
    if (room.createdAt + 7_200_000 <= Date.now()) {
      this.clearRoom(root)
      return null
    }
    // Parents (initial person/request) sort before their individual updates.
    const data: Update = {}
    for (const key of Object.keys(localStorage).filter(k => k.startsWith(root + '/')).sort()) {
      const value = localStorage.getItem(key)
      if (value) data[key.slice(root.length)] = JSON.parse(value)
    }
    return streamEvent(room, 'patch', JSON.stringify({ path: '/', data }))
  }
  private clearRoom(root: string) {
    for (const key of Object.keys(localStorage)) {
      if (key === root || key.startsWith(root + '/')) localStorage.removeItem(key)
    }
  }
  protected override save(code: string, room: Room | null, changes: Update) {
    const root = prefix + code
    // Never overwrite a sibling's update, even if two renderers briefly see
    // different storage snapshots while exchanging check-ins or feedback.
    if (!room) this.clearRoom(root)
    else for (const [path, value] of Object.entries(changes)) {
      localStorage.setItem(path ? root + '/' + path : root, JSON.stringify(value))
    }
    this.channel.postMessage(code)
  }
  override watch(code: string, receive: Receive) {
    const stop = super.watch(code, receive)
    const resume = () => receive(this.load(code))
    // A BroadcastChannel message can beat propagation of localStorage to the
    // other tab's renderer. Read again after that renderer sees the write.
    const sync = (event: StorageEvent) => {
      if (event.key === prefix + code || event.key?.startsWith(prefix + code + '/')) resume()
    }
    window.addEventListener('storage', sync)
    document.addEventListener('visibilitychange', resume)
    window.addEventListener('pageshow', resume)
    return () => {
      stop()
      window.removeEventListener('storage', sync)
      document.removeEventListener('visibilitychange', resume)
      window.removeEventListener('pageshow', resume)
    }
  }
  close() { this.channel.close() }
}
