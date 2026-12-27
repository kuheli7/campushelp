import type { Transport } from './transport'

export type Seat = { owner?: string; person?: string; createdAt?: number }
export type Run = (action: () => Promise<void>) => void
export type Actions = { db: Transport; code: string; run: Run }
export type Change = (changes: Record<string, unknown>) => void

const page = new URL(import.meta.env.BASE_URL + 'live.html', location.origin)

export function link(local: boolean, code?: string) {
  const url = new URL(page)
  if (local) url.searchParams.set('local', '1')
  if (code) url.searchParams.set('room', code)
  return url.href
}

// Two windows share localStorage. Give each local trial tab its own identity key.
// The share link carries only the code and mode, never someone's seat.
function key(local: boolean, code: string) {
  if (!local) return 'campushelp:live:' + code
  const slot = sessionStorage.getItem('campushelp:tab') ?? crypto.randomUUID()
  sessionStorage.setItem('campushelp:tab', slot)
  return 'campushelp:local:' + slot + ':' + code
}

export function remember(local: boolean, code: string, seat: Seat) {
  localStorage.setItem(key(local, code), JSON.stringify(seat))
}

export function recall(local: boolean, code: string): Seat {
  return JSON.parse(localStorage.getItem(key(local, code)) ?? '{}')
}

export function time(t: number) {
  const d = new Date(t)
  return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0')
}

export function today(value: string) {
  const [hours, minutes] = value.split(':').map(Number)
  return new Date().setHours(hours, minutes, 0, 0)
}
