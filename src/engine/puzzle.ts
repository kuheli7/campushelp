import type { PlaceId } from './campus'
import { askerSlots, assign, bestOption, canOffer } from './match'
import type { Request } from './types'
import { World } from './world'

export type PuzzleRow = { name: string; title: string; from: PlaceId; to: PlaceId; by: number; choices: { helperId: number; extra: number }[] }
export type Puzzle = { now: number; rows: PuzzleRow[]; names: Record<number, string>; best: number[] }
export type PlanScore = { helped: number; extra: number }

const SIZE = 5
/** Simulated days with a good puzzle in them: taking the easiest pair each time leaves someone without help. */
export const PUZZLE_SEEDS = [29, 84, 179, 258, 122, 36]

/** Five requests that are open together on a simulated day, and everyone who could really do each one. */
export function makePuzzle(seed: number): Puzzle | null {
  const w = new World({ seed, helperShare: 0.12, requests: 90 })
  const walks = w.upcoming().filter((r) => r.kind === 'help' && !r.urgent)
  for (let i = 0; i + SIZE <= walks.length; i++) {
    const group = walks.slice(i, i + SIZE)
    const now = group[SIZE - 1].at
    if (now - group[0].at > 20 || new Set(group.map((r) => r.requesterId)).size < SIZE) continue
    const asking = new Set(group.map((r) => r.requesterId))
    const rows = group.map((g, id): PuzzleRow => {
      const r: Request = { ...g, id, postedAt: g.at, status: 'open', excluded: [], rematches: 0, mine: false }
      const slots = askerSlots(w.people[g.requesterId], r, now, w.routes)
      const choices = w.people.filter((p) => !asking.has(p.id) && canOffer(p, r)).flatMap((p) => {
        const o = bestOption(p, slots, r, now, w.routes)
        return o ? [{ helperId: p.id, extra: o.detour }] : []
      })
      return { name: w.people[g.requesterId].name.split(' ')[0], title: g.title, from: g.from, to: g.to, by: g.deadline, choices: choices.sort((a, b) => a.extra - b.extra || a.helperId - b.helperId) }
    })
    const helpers = [...new Set(rows.flatMap((r) => r.choices.map((c) => c.helperId)))]
    const names = Object.fromEntries(helpers.map((id) => [id, w.people[id].name.split(' ')[0]]))
    const picks = assign(rows.map((r) => helpers.map((id) => r.choices.find((c) => c.helperId === id)?.extra ?? null)))
    const puzzle = { now, rows, names, best: picks.map((p) => (p < 0 ? -1 : helpers[p])) }
    const distinct = new Set(Object.values(names)).size === helpers.length && new Set(rows.map((r) => r.name)).size === SIZE
    const small = rows.every((r) => r.choices.length > 0 && r.choices.length <= 5)
    if (distinct && small && score(puzzle, puzzle.best).helped > score(puzzle, easiestFirst(puzzle)).helped) return puzzle
  }
  return null
}

/** What most people try first: go down the list and give each person the closest volunteer still free. */
export function easiestFirst(p: Puzzle): number[] {
  const used = new Set<number>()
  return p.rows.map((r) => {
    const c = r.choices.find((x) => !used.has(x.helperId))
    if (c) used.add(c.helperId)
    return c?.helperId ?? -1
  })
}

export function score(p: Puzzle, plan: number[]): PlanScore {
  const picked = p.rows.flatMap((r, i) => r.choices.filter((c) => c.helperId === plan[i]))
  return { helped: picked.length, extra: picked.reduce((n, c) => n + c.extra, 0) }
}
