import { useState } from 'react'
import { findTopic, topicById } from '../engine/topics'

export type Note = { id: string; title: string; topicId: string; author: string; price: number; body: string; mine?: boolean }

/** Short sample notes written for this demo. The authors are made up, like everyone else on this campus. */
export const SAMPLES: Note[] = [
  { id: 'n1', title: '3NF in one page', topicId: 'normal', author: 'Kavya R., 3rd year', price: 0, body: 'Start with this test: every non-key column must depend on the key, the whole key, and nothing but the key.\n\n1NF: one value per cell.\n2NF: no column depends on only part of a combined key.\n3NF: no column depends on another non-key column. That is what “transitive dependency” means.\n\nExample: Student(roll_no, dept_id, dept_name). dept_name depends on dept_id, and dept_id depends on roll_no. Move dept_name to Department(dept_id, dept_name).\n\nCommon mistake: checking 3NF first. Always check 2NF before it.' },
  { id: 'n2', title: 'Recursion without panic', topicId: 'recursion', author: 'Rohan D., 4th year', price: 0, body: 'Write two things, in this order.\n\n1. Base case: the smallest input, answered directly.\n2. Recursive step: assume the function already works for a smaller input, then use that answer.\n\nfactorial(0) = 1\nfactorial(n) = n × factorial(n − 1)\n\nTo trace it, draw each call as a box stacked on the last one. Boxes close from the top down.\n\nCommon mistake: a step that never gets closer to the base case, so the stack overflows.' },
  { id: 'n3', title: 'Which SQL join do I need?', topicId: 'joins', author: 'Fatima P., 3rd year', price: 10, body: 'Ask one question: which rows must survive even when there is no match?\n\nNeither side: INNER JOIN.\nAll rows on the left: LEFT JOIN.\nAll rows on both sides: FULL OUTER JOIN.\n\nTo find rows with no match, use LEFT JOIN and then WHERE right_table.id IS NULL.\n\nCommon mistake: putting a condition on the right table in WHERE after a LEFT JOIN. It drops the unmatched rows. Put it in ON.' },
  { id: 'n4', title: 'Bayes with a table, not a formula', topicId: 'bayes', author: 'Joel M., 4th year', price: 10, body: 'Imagine 1,000 people. A disease affects 1%. The test catches 90% of cases and wrongly flags 5% of healthy people.\n\nIll: 10 people, 9 test positive.\nHealthy: 990 people, about 50 test positive.\n\nSo a positive result means 9 out of about 59 are really ill: about 15%.\n\nThe formula says the same thing: P(ill | positive) = P(positive | ill) × P(ill) ÷ P(positive).' },
  { id: 'n5', title: 'Dynamic programming: knapsack', topicId: 'dp', author: 'Sana P., 4th year', price: 15, body: 'Use it when the same smaller problem keeps coming back.\n\nLet best[i][w] be the best value using the first i items and weight limit w.\n\nSkip item i: best[i−1][w].\nTake item i: value[i] + best[i−1][w − weight[i]].\nKeep the larger one.\n\nFill the table row by row. The answer is the last cell.\n\nTo use one row only, loop w from high to low, or you will count an item twice.' },
  { id: 'n6', title: 'Integration by parts: what to pick', topicId: 'integration', author: 'Harsh G., 2nd year', price: 0, body: '∫ u dv = uv − ∫ v du\n\nPick u as the first type you see in this order: logs, inverse trig, algebra, trig, exponentials.\n\nExample: ∫ x eˣ dx. u = x, dv = eˣ dx. So the answer is x eˣ − eˣ + C.\n\nIf the new integral looks harder than the old one, swap your choice.' },
]

type Saved = { credits: number; owned: string[]; reported: string[]; added: Note[] }
const KEY = 'campushelp-notes-v1'
const fresh: Saved = { credits: 30, owned: [], reported: [], added: [] }
function load(): Saved {
  try { return { ...fresh, ...JSON.parse(localStorage.getItem(KEY) ?? '{}') } } catch { return fresh }
}

export function useNotes() {
  const [saved, setSaved] = useState(load)
  const save = (next: Saved) => {
    setSaved(next)
    try { localStorage.setItem(KEY, JSON.stringify(next)) } catch { /* private browsing: keep it for this visit only */ }
  }
  const all = [...saved.added, ...SAMPLES].filter((n) => !saved.reported.includes(n.id))
  return {
    credits: saved.credits,
    canRead: (n: Note) => n.price === 0 || !!n.mine || saved.owned.includes(n.id),
    search: (q: string) => searchNotes(all, q),
    buy: (n: Note) => { if (saved.credits >= n.price) save({ ...saved, credits: saved.credits - n.price, owned: [...saved.owned, n.id] }) },
    report: (n: Note) => save({ ...saved, reported: [...saved.reported, n.id] }),
    remove: (n: Note) => save({ ...saved, added: saved.added.filter((x) => x.id !== n.id) }),
    add: (n: Omit<Note, 'id' | 'author' | 'mine'>) => save({ ...saved, added: [{ ...n, id: `mine-${Date.now()}`, author: 'You', mine: true }, ...saved.added] }),
  }
}

export function searchNotes(notes: Note[], query: string): Note[] {
  const q = query.trim().toLowerCase()
  if (!q) return notes
  const topic = findTopic(q)
  if (topic) return notes.filter((n) => n.topicId === topic.id)
  return notes.filter((n) => `${n.title} ${topicById[n.topicId].name} ${topicById[n.topicId].course}`.toLowerCase().includes(q))
}
