import { PLACES, type PlaceId } from './campus'
import { findTopic, type Topic } from './topics'
import { DAY_END } from './world'

export type Draft = {
  kind: 'help' | 'coaching' | 'notes'
  from?: PlaceId
  to?: PlaceId
  by?: number
  topic?: Topic
  stepFree: boolean
  urgent: boolean
  womenOnly: boolean
  ambiguity?: 'multiple' | 'none'
  tooLate: boolean // a time was given, but it has passed or the campus is closed by then
}

/** Reads a plain sentence into a draft, which the student checks before anything is sent. */
export function parseRequest(text: string, now: number): Draft {
  const t = ` ${text.toLowerCase().replace(/\s+/g, ' ')} `
  const found = PLACES.flatMap((p) => {
    const hits = p.aliases.map((a) => t.search(new RegExp(`\\b${a}\\b`))).filter((at) => at >= 0)
    const at = Math.min(...hits)
    return hits.length ? [{ id: p.id, at, before: t.slice(0, at) }] : []
  }).sort((a, b) => a.at - b.at)
  const to = found.find((f) => /\b(to|till|until|reach)( the)? $/.test(f.before))
  const others = found.filter((f) => f !== to)
  const from = others.find((f) => /\b(from|at|in)( the)? $/.test(f.before)) ?? others[0]
  // "Join me" describes company, even when another part of the request asks about a topic.
  const topic = findTopic(t.replace(/\bjoin (me|us)\b/g, '')) ?? undefined
  const time = parseTime(t, now)
  const urgent = HURT.test(t) || (!topic && UNWELL.test(t))
  const stepFree = urgent || NO_STAIRS.test(t) || /\b(crutch(es)?|wheelchair|step[- ]free|no stairs|avoid (the )?stairs)\b/.test(t)
  const notes = /\b(notes|pdf|summary|cheat sheet)\b/.test(t)
  // Students also say "walk me through" when asking for an explanation.
  const intent = t.replace(/\bwalk me through\b/g, 'explain')
  const coaching = !!topic && COACHING.test(intent)
  const walk = urgent || !!to || WALK.test(intent)
  const matches = Number(walk) + Number(coaching) + Number(notes)
  return {
    kind: urgent ? 'help' : notes ? 'notes' : coaching && !walk ? 'coaching' : 'help',
    ambiguity: matches > 1 ? 'multiple' : matches === 0 ? 'none' : undefined,
    urgent, stepFree, womenOnly: WOMEN_ONLY.test(t), topic,
    from: from?.id, to: to?.id ?? (urgent ? 'health' : undefined), by: time ?? undefined, tooLate: time === null,
  }
}

// Only being hurt or unwell counts. A deadline is not an emergency.
const HURT = /\b(broke|broken|fracture[ds]?|sprain(ed)?|twisted|hurts?|injured|fell(?! (behind|asleep|short|for|apart|through|in love))|bleeding|(can['’]?t|cannot|can not|unable to) walk|faint(ed|ing)?|dizzy|need a doctor)\b/
const UNWELL = /\b(emergency|asthma|feel(ing)? (sick|ill|unwell))\b/
const NO_STAIRS = /\b(can['’]?t|cannot|can not|unable to|don['’]?t) (use|take|climb|do|manage)( the| any)? (stairs|steps)\b/
const WALK = /\b(walk|carry|escort|accompany|join (me|us)|meet me|take me|guide me)\b/
const COACHING = /\b(explain|teach|tutor|coach|help (me )?(with|understand)|stuck on|struggling with|don['’]?t (get|understand)|what (is|are)|how (do|does))\b/
const WOMEN_ONLY = /\b((women|woman|females?|girls?)[- ]only|only (a )?(women|woman|females?|girls?)|(women|woman|female|girl) (helpers?|volunteers?|coaches|coach|tutors?|to (walk|help|accompany|teach))|(need|want|prefer|like|send|find|with|can|could) (me )?(a |another )?(woman|women|female|girl))\b/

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
