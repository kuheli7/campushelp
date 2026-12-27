import { describe, expect, it } from 'vitest'
import { PLACES } from './campus'
import { parseRequest } from './parse'

const injury = { kind: 'help', urgent: true, stepFree: true }
const cases = [
  { text: 'I broke my leg', expected: { ...injury, to: 'health' } },
  { text: 'My ankle hurts', expected: injury },
  { text: "I'm hurt, carry my notes to the library", expected: { ...injury, to: 'library' } },
  { text: 'Can you join me at the library?', expected: { kind: 'help', from: 'library', urgent: false, topic: undefined } },
  { text: 'I need a woman to walk me to Block C', expected: { kind: 'help', womenOnly: true, to: 'blockC' } },

  { text: 'I fell near the canteen and I’m bleeding', expected: injury },
  { text: 'I can’t walk after football practice', expected: injury },
  { text: 'I have a wrist fracture, can you still teach me recursion?', expected: injury },
  { text: 'I use a wheelchair. Meet me at the library', expected: { kind: 'help', stepFree: true, urgent: false } },
  { text: 'I cannot climb the stairs to Block C', expected: { kind: 'help', stepFree: true, urgent: false } },
  { text: 'Can you explain SQL joins before my lab?', expected: { kind: 'coaching', topic: { id: 'joins' } } },
  { text: 'I’m stuck on the base case in recursion', expected: { kind: 'coaching', topic: { id: 'recursion' } } },
  { text: 'Does anyone have notes on dynamic programming?', expected: { kind: 'notes', topic: { id: 'dp' } } },
  { text: 'Women only please, I need help with pointers in C', expected: { kind: 'coaching', womenOnly: true, topic: { id: 'pointers' } } },
  { text: 'Can you explain Bayes and share your notes?', expected: { kind: 'notes', topic: { id: 'bayes' } } },
  { text: 'I fell behind in DBMS, can someone explain normalisation?', expected: { kind: 'coaching', urgent: false, topic: { id: 'normal' } } },
  { text: 'I fell asleep and missed the lab, any notes on recursion?', expected: { kind: 'notes', urgent: false, topic: { id: 'recursion' } } },
]

describe('reading student requests', () => {
  it.each(PLACES)('reads $name in either direction', ({ id, name }) => {
    const other = id === 'library' ? 'Block B' : 'the library'
    expect(parseRequest(`Walk me from ${other} to the ${name} by 11.`, 615).to).toBe(id)
    expect(parseRequest(`Walk me from the ${name} to ${other} by 11.`, 615).from).toBe(id)
  })

  it('distinguishes a broken strap from a broken bone', () => {
    expect(parseRequest('My backpack strap broke. Please carry my bag to class by 10:40.', 615)).toMatchObject({ urgent: false, by: 640 })
    for (const text of ['I broke my left wrist', 'My foot is broken', 'My arm broke', 'I broke a finger']) {
      expect(parseRequest(text, 615)).toMatchObject(injury)
    }
    expect(parseRequest('My broken backpack strap hurts my hand', 615).urgent).toBe(true)
    expect(parseRequest('My bag broke in my hand', 615).urgent).toBe(false)
  })

  it.each(["I'm not hurt", 'I am not injured', 'No injury'])('respects “%s”', (text) => {
    expect(parseRequest(`${text}. Walk me to Block C by 10:45.`, 615)).toMatchObject({ urgent: false, by: 645 })
    expect(parseRequest(`${text}, but I feel sick`, 615).urgent).toBe(true)
  })

  it.each(['No men please', 'female volunteer', 'a girl', 'only women'])('honours “%s” for a walk', (text) => {
    expect(parseRequest(`Walk me from Block B to Block C by 11. ${text}.`, 615).womenOnly).toBe(true)
  })

  it('separates coaching starts from deadlines', () => {
    const draft = parseRequest('Explain recursion at 2pm.', 615)
    expect(draft).toMatchObject({ kind: 'coaching', startAt: 840 })
    expect(draft.by).toBeUndefined()
    expect(parseRequest('Explain recursion by 2pm.', 615).by).toBe(840)
  })

  it('flags a session too long for the deadline', () => {
    expect(parseRequest('Explain recursion by 10:30.', 615)).toMatchObject({ by: 630, tooSoon: true })
    expect(parseRequest('Explain recursion by 10:46.', 615)).toMatchObject({ tooSoon: false })
  })

  it('keeps unknown notes topics for the shelf', () => {
    expect(parseRequest('Notes on machine learning.', 615)).toMatchObject({ kind: 'notes', notesQuery: 'machine learning' })
  })

  it.each(['Carry me to Block C', 'Can someone lift me'])('flags “%s” for a safe alternative', (text) => {
    expect(parseRequest(text, 615)).toMatchObject({ carryPerson: true })
    expect(parseRequest('Carry my bag to Block C', 615)).toMatchObject({ carryPerson: false })
  })

  it('allows someone to carry her bag', () => {
    expect(parseRequest('Can you carry her bag to the library?', 615).carryPerson).toBe(false)
  })

  it.each(cases)('$text', ({ text, expected }) => {
    expect(parseRequest(text, 615)).toMatchObject(expected)
  })

  it.each(['broken leg', 'ankle sprain', 'twisted knee', 'injured foot', 'I fell', 'I’m bleeding', "I can't walk"])('recognises %s even alongside notes', (text) => {
    expect(parseRequest(text + ', I need my notes', 615)).toMatchObject({ ...injury, ambiguity: 'multiple' })
  })

  it.each(['Women-only please', 'Only women', 'Women volunteers only', 'A woman to walk me home', 'A female volunteer, please', 'I prefer a woman'])('recognises %s', (text) => {
    expect(parseRequest(text, 615).womenOnly).toBe(true)
  })

  it('understands a request to walk through a topic', () => {
    expect(parseRequest('Could you walk me through SQL joins?', 615)).toMatchObject({
      kind: 'coaching', topic: { id: 'joins' }, ambiguity: undefined,
    })
  })

  it('distinguishes conflicting requests from a single kind and an unclear request', () => {
    expect(parseRequest('Explain Bayes and share notes', 615).ambiguity).toBe('multiple')
    expect(parseRequest('Walk me to class and teach me SQL', 615).ambiguity).toBe('multiple')
    expect(parseRequest('Notes on SQL joins', 615).ambiguity).toBeUndefined()
    expect(parseRequest('Can anybody help?', 615).ambiguity).toBe('none')
  })

  it.each(['Recursion', 'My teacher uses SQL', 'Help with disjointed sentences', 'An unexplained integral'])('requires a topic and a coaching cue in "%s"', (text) => {
    expect(parseRequest(text, 615)).toMatchObject({ kind: 'help', ambiguity: 'none', womenOnly: false })
  })
})
