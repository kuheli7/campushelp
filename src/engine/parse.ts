import { PLACES, type PlaceId } from './campus'
import { COACHING_MINUTES } from './match'
import { findTopic, type Topic } from './topics'
import { DAY_END } from './world'

export type Draft = {
  kind: 'help' | 'coaching' | 'notes'
  from?: PlaceId
  to?: PlaceId
  unknownFrom?: string
  unknownTo?: string
  meetAfter?: number
  by?: number
  startAt?: number
  tooSoon: boolean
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
  const sentence = text.trim().replace(/\s+/g, ' ')
  const t = sentence.toLowerCase()
  // A classroom is the destination. Keep the original time cues for the clock below.
  const route = sentence.replace(/\b(?:to (?:my |the )?)?class (?:is )?(?:at \d{1,2}(?:[:.]\d{2})? *(?:am|pm)? )?in /i, 'to ')
  const to = readPlace(route, /\b(?:to|till|until|reach) (?!(?:(?:my |the )?class|get|walk|carry|use|take|climb|help|meet)\b)(?:the )?/gi)
  const from = readPlace(route, /\bfrom (?:the )?/gi)
    ?? readPlace(route, /\b(?:at|near|in) (?!\d|(?:a )?wheelchair\b)(?:the )?/gi)
  // "Join me" describes company, even when another part of the request asks about a topic.
  const topic = findTopic(t.replace(/\bjoin (me|us)\b/g, '')) ?? undefined
  const withoutStairs = t.replace(NO_STAIRS, '')
  const symptoms = withoutStairs.replace(/\b(not (hurt|injured)|no injury)\b/g, '')
  const urgent = HURT.test(symptoms) || BREAK.test(symptoms) || (!topic && UNWELL.test(symptoms))
  const stepFree = urgent || withoutStairs !== t || /\b(crutch(es)?|wheelchair|step[- ]free|no stairs|avoid (the )?stairs)\b/.test(t)
  const carryPerson = CARRY_PERSON.test(t)
  // Students also say "walk me through" when asking for an explanation.
  const intent = t.replace(/\bwalk me through\b/g, 'explain')
  const coaching = !!topic && COACHING.test(intent)
  const carrying = /\b(?:carry(?:ing)?|carried)\b/.test(t)
  const walk = urgent || carryPerson || carrying || !!to || WALK.test(intent)
  const notes = !carrying && /\b(notes|pdf|summary|cheat sheet)\b/.test(t)
    && (/\b(?:share|get|send|give|need) (?:me )?(?:(?:some|my|your|the) )?notes\b/.test(t)
      || (!walk && (!!topic || /\bnotes (on|for|about)\b/.test(t))))
  const matches = Number(walk) + Number(coaching) + Number(notes)
  const kind = urgent ? 'help' : notes ? 'notes' : coaching && !walk ? 'coaching' : 'help'
  const meeting = kind === 'help' && t.match(/\bmeet\b[^.?!]*?\b(at \d{1,2}(?:[:.]\d{2})? *(?:am|pm)?\b)/)
  const meet = meeting ? parseTime(meeting[1], now) : undefined
  const deadline = kind === 'help' && (t.match(/\bby \d/) ?? t.match(/\bbefore \d/))
  const time = parseTime(deadline ? t.slice(deadline.index) : meeting ? t.replace(meeting[0], '') : t, now)
  const starts = kind === 'coaching' && time?.at
  const by = starts ? undefined : time?.minutes
  return {
    kind, carryPerson, by, startAt: starts ? time.minutes : undefined,
    tooSoon: kind === 'coaching' && by !== undefined && Math.ceil(now) + 1 + COACHING_MINUTES > by,
    ambiguity: matches > 1 ? 'multiple' : matches === 0 ? 'none' : undefined,
    urgent, stepFree, womenOnly: WOMEN_ONLY.test(t) || /\b(no males?|no men|a girl)\b/.test(t), topic,
    from: from?.id, to: to ? to.id : urgent ? 'health' : undefined,
    unknownFrom: from?.unknown, unknownTo: to?.unknown, meetAfter: meet?.minutes, tooLate: time === null,
  }
}

// Match a whole place phrase, so "Music Hall" cannot turn into the alias "Hall".
function readPlace(sentence: string, cue: RegExp) {
  for (const match of sentence.matchAll(cue)) {
    const name = sentence.slice(match.index + match[0].length)
      .split(/[,.?!;]|\b(?:to|from|at|by|before|after|and|with|for|please|no|without|women|only|today|tomorrow)\b/i)[0].trim()
    if (!name) continue
    const place = PLACES.find(p => [p.name.toLowerCase(), ...p.aliases].includes(name.toLowerCase()))
    return place ? { id: place.id } : { unknown: name }
  }
}

// Only being hurt or unwell counts. A deadline is not an emergency.
const HURT = /\b(fracture[ds]?|sprain(ed)?|twisted|hurts?|injured|fell(?! (behind|asleep|short|for|apart|through|in love))|bleeding|(can['’]?t|cannot|can not|unable to) walk|faint(ed|ing)?|dizzy|need a doctor)\b/
const BODY_PART = '(?:leg|arm|ankle|wrist|foot|hand|finger|toe|bone|rib|knee|elbow|shoulder|collarbone|hip|nose|back|jaw|thumb)s?'
const BREAK = new RegExp(`\\b(?:broken? (?:(?:my|his|her|their|a|an|the) )?(?:(?:left|right) )?${BODY_PART}|${BODY_PART} (?:(?:is|was|has|got) )?broken?)\\b`)
const CARRY_PERSON = /\b(carry|lift) (me|us|him|her(?= (?:to|from|up|please)\b|[.?!,]|\s*$)|someone|a person)\b/
const UNWELL = /\b(emergency|asthma|feel(ing)? (sick|ill|unwell))\b/
const NO_STAIRS = /\b(can['’]?t|cannot|can not|unable to|don['’]?t) (?:walk (?:up|down)stairs|(?:use|take|climb|do|manage|walk(?: up| down| on)?)(?: the| any)? (?:stairs|steps))\b/g
const WALK = /\b(walk|escort|accompany|join (me|us)|meet me|take me|guide me)\b/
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
