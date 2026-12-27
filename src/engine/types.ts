import type { PlaceId, Point } from './campus'

/** All times are minutes after midnight. */
export type Busy = {
  kind: 'arrive' | 'class' | 'leave' | 'job' | 'walk'
  start: number; end: number
  place: PlaceId; endPlace: PlaceId
  label: string
  jobId?: number
  path?: Point[] // the way they walk, fixed once it has started
}

export type Person = {
  id: number; name: string; year: 1 | 2 | 3 | 4; gender: 'woman' | 'man' | 'nonbinary'
  helps: boolean; teaches: string[]
  passedCourses: { name: string; year: number }[]
  stepFree: boolean // needs step-free routes even when walking alone
  you?: boolean // played by the person using the app
  onCall?: boolean // opted into immediate injury dispatch and available this round
  maxDetour: number // extra walking minutes this person accepts
  busy: Busy[] // sorted; the first is 'arrive' and the last is 'leave'
  seats: { from: number; place: PlaceId }[] // where they sit in each gap
}

export type Kind = 'help' | 'coaching'

export type Match = {
  helperId: number; start: number; end: number; place: PlaceId; to: PlaceId
  detour: number; origin: PlaceId // change in walking minutes, negative for a saving
  prevEnd: number; prevLabel: string // what they finish before this
  next: PlaceId; nextLabel: string; nextStart: number
  considered: number[] // willing people checked
  feasible: number[] // of those, the ones who could really do it
}

export type Request = {
  id: number; requesterId: number; kind: Kind; title: string
  from: PlaceId; to: PlaceId; topicId?: string
  postedAt: number; deadline: number // requested time, before any arrival buffer
  startAt?: number // exact coaching start, if specified
  duration: number // coaching minutes; unused for help
  stepFree: boolean; womenOnly: boolean
  urgent?: boolean // someone is hurt: go first, come soonest, and volunteers accept a longer detour
  cancelled?: { kind: Kind; title: string; helperId: number }[] // bookings displaced by this injury
  excluded: number[]; rematches: number
  status: 'open' | 'matched' | 'active' | 'done' | 'unfilled'
  match?: Match; mine: boolean; confirmedAt?: number
}
