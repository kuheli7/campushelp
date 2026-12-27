import { PLACES, type PlaceId } from './campus'
import { findTopic, type Topic } from './topics'
import { DAY_END } from './world'

export type Draft = { kind: 'help' | 'coaching' | 'notes'; from?: PlaceId; to?: PlaceId; by?: number; topic?: Topic; stepFree: boolean; urgent: boolean
  tooLate: boolean // a time was given, but it has passed or the campus is closed by then
}

/** Reads a plain sentence into a draft, which the student checks before anything is sent. */
export function parseRequest(text: string, now: number): Draft {
  const t = ` ${text.toLowerCase()} `
  const found = PLACES.flatMap((p) => {
    const hits = p.aliases.map((a) => t.search(new RegExp(`\\b${a}\\b`))).filter((at) => at >= 0)
    const at = Math.min(...hits)
    return hits.length ? [{ id: p.id, at, before: t.slice(0, at) }] : []
  }).sort((a, b) => a.at - b.at)
  const to = found.find((f) => /\b(to|till|until|reach)( the)? $/.test(f.before))
  const others = found.filter((f) => f !== to)
  const from = others.find((f) => /\b(from|at|in)( the)? $/.test(f.before)) ?? others[0]
  const topic = findTopic(text) ?? undefined
  const time = parseTime(t, now)
  const urgent = HURT.test(t) || (!topic && UNWELL.test(t))
  return {
    kind: /\b(notes|pdf|summary|cheat sheet)\b/.test(t) ? 'notes' : topic && !to && !urgent ? 'coaching' : 'help',
    urgent, from: from?.id, to: to?.id ?? (urgent ? 'health' : undefined), by: time ?? undefined, tooLate: time === null, topic,
    stepFree: /\b(can['’]?t|cannot|can not|unable to|don['’]?t) (use|take|climb|do|manage)( the| any)? (stairs|steps)\b/.test(t) || /\b(crutch(es)?|wheelchair|step[- ]free|no stairs|avoid stairs|broken (leg|ankle|foot)|sprained|twisted my (ankle|knee|foot))\b/.test(t),
  }
}

// Only being hurt or unwell counts. A deadline is not an emergency.
const HURT = /\b(hurt (my|me)|(got|been|am|i['’]?m) hurt|injured|bleeding|faint(ed|ing)?|dizzy|twisted my|sprained my|need a doctor)\b/
const UNWELL = /\b(emergency|asthma|feel(ing)? (sick|ill|unwell))\b/ // easier to say in passing, so a topic wins over these

function parseTime(t: string, now: number): number | null | undefined {
  const m = t.match(/\b(?:by|at|before|for)\s+(\d{1,2})(?:[:.](\d{2}))?\s*(am|pm)?\b/)
  if (!m) return undefined
  let h = Number(m[1])
  const min = Number(m[2] ?? 0)
  if (h > 23 || min > 59) return undefined
  if (m[3] === 'pm' && h < 12) h += 12
  if (m[3] === 'am' && h === 12) h = 0
  let at = h * 60 + min
  if (!m[3] && at <= now && h < 12) at += 720
  return at > now && at <= DAY_END ? at : null
}

export function clock(minutes: number): string {
  const m = Math.floor(minutes)
  const h = Math.floor(m / 60)
  return `${h % 12 || 12}:${String(m % 60).padStart(2, '0')} ${h < 12 ? 'am' : 'pm'}`
}
