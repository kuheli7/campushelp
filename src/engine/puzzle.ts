import type { PlaceId } from './campus'
import { askerSlots, assign, bestOption, canOffer } from './match'
import { displayName } from './people'
import type { Request } from './types'
import { World } from './world'

export type PuzzleRow = { name: string; title: string; from: PlaceId; to: PlaceId; by: number; choices: { helperId: number; extra: number }[] }
export type Puzzle = { now: number; rows: PuzzleRow[]; names: Record<number, string>; best: number[] }
export type PlanScore = { helped: number; extra: number }

const SIZE = 5
/** Simulated days with a good puzzle in them: taking the easiest pair each time leaves someone without help. */
export const PUZZLE_SEEDS = [29, 10, 14, 258, 122, 36]

/** Five requests that are open together on a simulated day, and everyone who could really do each one. */
export function makePuzzle(seed: number): Puzzle | null {
  const w = new World({ seed, helperShare: 0.12, requests: 90 })
  const walks = w.upcoming().filter((r) => r.kind === 'help' && !r.urgent)
  for (let i = 0; i + SIZE <= walks.length; i++) {
    const group = walks.slice(i, i + SIZE)
    const now = group[SIZE - 1].at
    if (now - group[0].at > 20 || new Set(group.map((r) => r.requesterId)).size < SIZE) continue
    const asking = new Set(group.map((r) => r.requesterId))
    const options = group.map((g, id) => {
      const r: Request = { ...g, id, postedAt: g.at, status: 'open', excluded: [], rematches: 0, mine: false }
      const slots = askerSlots(w.people[g.requesterId], r, now, w.routes)
      const choices = w.people.filter((p) => !asking.has(p.id) && canOffer(p, r)).flatMap((p) => {
        const o = bestOption(p, slots, r, now, w.routes)
        return o ? [{ helperId: p.id, extra: o.detour }] : []
      })
      return choices.sort((a, b) => a.extra - b.extra || a.helperId - b.helperId)
    })
    if (options.some((choices) => !choices.length || choices.length > 5)) continue
    const helpers = [...new Set(options.flat().map((c) => c.helperId))]
    const everyone = [...asking, ...helpers]
    const names = Object.fromEntries(helpers.map((id) => [id, displayName(w, id, everyone)]))
    const rows = group.map((g, i): PuzzleRow => ({
      name: displayName(w, g.requesterId, everyone), title: g.title, from: g.from, to: g.to, by: g.deadline, choices: options[i],
    }))
    const picks = assign(rows.map((r) => helpers.map((id) => r.choices.find((c) => c.helperId === id)?.extra ?? null)))
    const puzzle = { now, rows, names, best: picks.map((p) => (p < 0 ? -1 : helpers[p])) }
    const distinct = new Set([...Object.values(names), ...rows.map((r) => r.name)]).size === everyone.length
    if (distinct && score(puzzle, puzzle.best).helped === SIZE && score(puzzle, easiestFirst(puzzle)).helped < SIZE) return puzzle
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
