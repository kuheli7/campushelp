import { PLACES, placeById, type PlaceId } from './campus'
import { makeRng } from './rng'
import { TOPICS, topicById } from './topics'
import type { Busy, Person } from './types'

const WOMEN = ['Asha', 'Ananya', 'Divya', 'Fatima', 'Grace', 'Ishita', 'Kavya', 'Lakshmi', 'Nandini', 'Priya', 'Riya', 'Sana', 'Shreya', 'Tara', 'Zoya', 'Aditi', 'Neha', 'Pooja', 'Maria', 'Leela']
const MEN = ['Arjun', 'Rohan', 'Karthik', 'Aditya', 'Imran', 'Joel', 'Nikhil', 'Pranav', 'Rahul', 'Sameer', 'Tenzin', 'Varun', 'Vikram', 'Yash', 'Dev', 'Farhan', 'Gautam', 'Harsh', 'Manav', 'Thomas']
const EITHER = ['Kiran', 'Noor', 'Jaya', 'Sasha', 'Robin']
const INITIALS = [...'ABCDGHJKLMNPRSTV']
const SLOTS = [9, 10, 11, 12, 14, 15, 16].map((h) => h * 60)
const CLASS_LENGTH = 50
const GAME_LENGTH = 55 // the shortest free gap worth going out to play in
const COURSES = [
  { name: 'Programming', year: 1 }, { name: 'Calculus', year: 1 }, { name: 'Economics', year: 1 },
  { name: 'Databases', year: 2 }, { name: 'Statistics', year: 2 }, { name: 'Algorithms', year: 2 },
]

/** The person using the app: Meera when asking, and Dev when helping. */
export const ME = 0
export const VOLUNTEER = 1

/** Use the initial only when two people on the same card share a first name. */
export function displayName({ people }: { people: Person[] }, id: number, others: number[] = []) {
  const { name } = people[id]
  const first = name.split(' ')[0]
  return others.some((other) => other !== id && people[other].name.split(' ')[0] === first) ? name : first
}

export type PeopleOptions = { count?: number; helperShare?: number; withVolunteer?: boolean }

export function makePeople(seed: number, { count = 220, helperShare = 0.2, withVolunteer = false }: PeopleOptions = {}): Person[] {
  const rng = makeRng(seed)
  const rooms = PLACES.filter((p) => p.teaches).map((p) => p.id)
  const hangouts = PLACES.filter((p) => p.hangout).map((p) => p.id)
  const people = Array.from({ length: count }, (_, id): Person => {
    const roll = rng.next()
    const gender = roll < 0.49 ? 'woman' : roll < 0.97 ? 'man' : 'nonbinary'
    const name = `${rng.pick(gender === 'woman' ? WOMEN : gender === 'man' ? MEN : EITHER)} ${rng.pick(INITIALS)}.`
    const year = rng.int(1, 4) as Person['year']
    // Drawn for everyone, so changing helperShare never reshuffles the timetables.
    const helperRoll = rng.next()
    const teachRoll = rng.next()
    const topics = [...new Set([rng.pick(TOPICS).id, rng.pick(TOPICS).id])]
    const maxDetour = rng.int(3, 8)
    let slots = SLOTS.filter(() => rng.chance(0.55))
    if (slots.length < 2) slots = [SLOTS[1], SLOTS[4]]
    const classes = slots.map((start) => ({ start, place: rng.pick(rooms) }))
    const seats = Array.from({ length: SLOTS.length + 1 }, () => rng.pick(hangouts))
    return makePerson(
      { id, name, year, gender, helps: helperRoll < helperShare, teaches: year >= 2 && teachRoll < helperShare * 1.8 ? topics : [], maxDetour },
      classes, seats, rng.int(5, 25), rng.int(0, 60),
    )
  })
  goPlay(people, seed)
  if (withVolunteer) people[VOLUNTEER] = {
    ...makePerson(
      { id: VOLUNTEER, name: 'Dev R.', year: 3, gender: 'man', helps: true, teaches: ['recursion', 'normal', 'joins'], maxDetour: 8 },
      [{ start: 540, place: 'blockB' }, { start: 720, place: 'blockB' }, { start: 900, place: 'labs' }],
      ['canteen', 'canteen', 'library', 'canteen'], 10, 110,
    ), you: true,
  }
  // Meera is on crutches, in the library until an 11:00 class in Block C.
  people[ME] = makePerson(
    { id: ME, name: 'Meera K.', year: 2, gender: 'woman', helps: false, teaches: [], maxDetour: 0 },
    [{ start: 540, place: 'blockA' }, { start: 660, place: 'blockC' }, { start: 840, place: 'labs' }],
    ['library', 'library', 'commons', 'library'], 10, 60,
  )
  return people
}

/** In longer gaps, some students play football or badminton instead of sitting somewhere. Its own dice, so timetables stay the same. */
function goPlay(people: Person[], seed: number) {
  const rng = makeRng(seed * 101 + 5)
  for (const p of people) p.seats = p.seats.map((s, i) => {
    const roll = rng.next()
    const long = p.busy[i + 1].start - s.from >= GAME_LENGTH
    return long && roll < 0.3 ? { ...s, place: roll < 0.18 ? 'football' : 'badminton' } : s
  })
}

function makePerson(who: Omit<Person, 'busy' | 'seats' | 'passedCourses' | 'stepFree'>, classes: { start: number; place: PlaceId }[], seats: PlaceId[], early: number, stay: number): Person {
  // Students passed the earlier years of this curriculum. Filter the original two topic draws
  // without rerolling, so the seed still gives everyone the same timetable.
  const passedCourses = COURSES.filter((c) => c.year < who.year)
  const teaches = who.teaches.filter((id) => passedCourses.some((c) => c.name === topicById[id].course))
  const last = classes[classes.length - 1].start + CLASS_LENGTH
  const busy: Busy[] = [
    { kind: 'arrive', start: 0, end: classes[0].start - early, place: 'gate', endPlace: 'gate', label: 'arrives' },
    ...classes.map((c): Busy => ({ kind: 'class', start: c.start, end: c.start + CLASS_LENGTH, place: c.place, endPlace: c.place, label: `class in ${placeById[c.place].name}` })),
    { kind: 'leave', start: last + 8 + stay, end: 24 * 60, place: 'gate', endPlace: 'gate', label: 'going home' },
  ]
  return { ...who, teaches, passedCourses, stepFree: who.id === ME, busy, seats: busy.slice(0, -1).map((b, i) => ({ from: b.end, place: seats[i % seats.length] })) }
}

/** Where someone sits during the gap that contains time t. */
export function seatAt(p: Person, t: number): PlaceId {
  let place = p.seats[0].place
  for (const s of p.seats) if (s.from <= t) place = s.place
  return place
}
