import { PLACES, type PlaceId } from './campus'
import { COACHING_MINUTES } from './match'
import { findTopic, type Topic } from './topics'
import { DAY_END } from './world'

export type Draft = {
  kind: 'help' | 'coaching' | 'notes'
  from?: PlaceId
  to?: PlaceId
  by?: number
  startAt?: number
  tooSoon: boolean
  notesQuery?: string
  carryPerson: boolean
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
    const hits = [p.name.toLowerCase(), ...p.aliases].map((a) => t.search(new RegExp(`\\b${a}\\b`))).filter((at) => at >= 0)
    const at = Math.min(...hits)
    return hits.length ? [{ id: p.id, at, before: t.slice(0, at) }] : []
  }).sort((a, b) => a.at - b.at)
  const to = found.find((f) => /\b(to|till|until|reach)( the)? $/.test(f.before))
  const others = found.filter((f) => f !== to)
  const from = others.find((f) => /\b(from|at|in)( the)? $/.test(f.before)) ?? others[0]
  // "Join me" describes company, even when another part of the request asks about a topic.
  const topic = findTopic(t.replace(/\bjoin (me|us)\b/g, '')) ?? undefined
  const symptoms = t.replace(/\b(not (hurt|injured)|no injury)\b/g, '')
  const urgent = HURT.test(symptoms) || BREAK.test(symptoms) || (!topic && UNWELL.test(symptoms))
  const stepFree = urgent || NO_STAIRS.test(t) || /\b(crutch(es)?|wheelchair|step[- ]free|no stairs|avoid (the )?stairs)\b/.test(t)
  const notes = t.match(/\b(notes|pdf|summary|cheat sheet)\b(?: (?:on|for|about))?\s*(.*)/)
  const notesQuery = notes ? topic?.name ?? notes[2].replace(/[.?! ]+$/, '') : undefined
  const carryPerson = CARRY_PERSON.test(t)
  // Students also say "walk me through" when asking for an explanation.
  const intent = t.replace(/\bwalk me through\b/g, 'explain')
  const coaching = !!topic && COACHING.test(intent)
  const walk = urgent || carryPerson || !!to || WALK.test(intent)
  const matches = Number(walk) + Number(coaching) + Number(!!notes)
  const kind = urgent ? 'help' : notes ? 'notes' : coaching && !walk ? 'coaching' : 'help'
  const time = parseTime(t, now)
  const starts = kind === 'coaching' && time?.at
  const by = starts ? undefined : time?.minutes
  return {
    kind, notesQuery, carryPerson, by, startAt: starts ? time.minutes : undefined,
    tooSoon: kind === 'coaching' && by !== undefined && Math.ceil(now) + 1 + COACHING_MINUTES > by,
    ambiguity: matches > 1 ? 'multiple' : matches === 0 ? 'none' : undefined,
    urgent, stepFree, womenOnly: WOMEN_ONLY.test(t) || /\b(no men|a girl)\b/.test(t), topic,
    from: from?.id, to: to?.id ?? (urgent ? 'health' : undefined), tooLate: time === null,
  }
}

// Only being hurt or unwell counts. A deadline is not an emergency.
const HURT = /\b(fracture[ds]?|sprain(ed)?|twisted|hurts?|injured|fell(?! (behind|asleep|short|for|apart|through|in love))|bleeding|(can['’]?t|cannot|can not|unable to) walk|faint(ed|ing)?|dizzy|need a doctor)\b/
const BODY_PART = '(?:leg|arm|ankle|wrist|foot|hand|finger|toe|bone|rib|knee|elbow|shoulder|collarbone|hip|nose|back|jaw|thumb)s?'
const BREAK = new RegExp(`\\b(?:broken? (?:(?:my|his|her|their|a|an|the) )?(?:(?:left|right) )?${BODY_PART}|${BODY_PART} (?:(?:is|was|has|got) )?broken?)\\b`)
const CARRY_PERSON = /\b(carry|lift) (me|us|him|her(?= (?:to|from|up|please)\b|[.?!,]|\s*$)|someone|a person)\b/
const UNWELL = /\b(emergency|asthma|feel(ing)? (sick|ill|unwell))\b/
const NO_STAIRS = /\b(can['’]?t|cannot|can not|unable to|don['’]?t) (use|take|climb|do|manage)( the| any)? (stairs|steps)\b/
const WALK = /\b(walk|carry|escort|accompany|join (me|us)|meet me|take me|guide me)\b/
const COACHING = /\b(explain|teach|tutor|coach|help (me )?(with|understand)|stuck on|struggling with|don['’]?t (get|understand)|what (is|are)|how (do|does))\b/
const WOMEN_ONLY = /\b((women|woman|females?|girls?)[- ]only|only (a )?(women|woman|females?|girls?)|(women|woman|female|girl) (helpers?|volunteers?|coaches|coach|tutors?|to (walk|help|accompany|teach))|(need|want|prefer|like|send|find|with|can|could) (me )?(a |another )?(woman|women|female|girl))\b/

export function offerWalk(text: string) {
  return text.trim().replace(/\s+/g, ' ').replace(new RegExp(CARRY_PERSON, 'gi'), (_, _verb, person: string, offset: number) =>
    `${offset === 0 ? 'Walk' : 'walk'} with ${person.toLowerCase()}`)
}

function parseTime(t: string, now: number) {
  const m = t.match(/\b(?:by|at|before|for)\s+(\d{1,2})(?:[:.](\d{2}))?\s*(am|pm)?\b/)
  if (!m) return undefined
  let h = Number(m[1])
  const min = Number(m[2] ?? 0)
  if (h > 23 || min > 59) return undefined
  if (m[3] === 'pm' && h < 12) h += 12
  if (m[3] === 'am' && h === 12) h = 0
  let at = h * 60 + min
  if (!m[3] && at <= now && h < 12) at += 720
  return at > now && at <= DAY_END ? { minutes: at, at: m[0].startsWith('at ') } : null
}

export function clock(minutes: number): string {
  const m = Math.floor(minutes)
  const h = Math.floor(m / 60)
  return `${h % 12 || 12}:${String(m % 60).padStart(2, '0')} ${h < 12 ? 'am' : 'pm'}`
}
