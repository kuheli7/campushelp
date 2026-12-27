/** The fictional campus. Coordinates are metres: x runs east, z runs south. */
export type PlaceId = 'gate' | 'library' | 'blockA' | 'blockB' | 'blockC' | 'labs' | 'canteen' | 'commons' | 'health' | 'hall' | 'football' | 'badminton'
export type Point = { x: number; z: number }
export type Box = { x: number; z: number; w: number; d: number; floors: number }
export type Ground = { x: number; z: number; w: number; d: number }
export type Place = { id: PlaceId; name: string; aliases: string[]; door: Point; box: Box | null; teaches: boolean; hangout: boolean
  ground?: Ground // an open-air sports area, instead of a building
}

export const COLLEGE = 'Rainfern College'

export const PLACES: Place[] = [
  { id: 'gate', name: 'Main Gate', aliases: ['gate', 'entrance'], door: { x: 210, z: 292 }, box: null, teaches: false, hangout: false },
  { id: 'library', name: 'Library', aliases: ['library', 'lib'], door: { x: 210, z: 172 }, box: { x: 210, z: 148, w: 64, d: 40, floors: 3 }, teaches: false, hangout: true },
  { id: 'blockA', name: 'Block A', aliases: ['block a', 'a block'], door: { x: 114, z: 100 }, box: { x: 85, z: 95, w: 50, d: 44, floors: 5 }, teaches: true, hangout: false },
  { id: 'blockB', name: 'Block B', aliases: ['block b', 'b block'], door: { x: 114, z: 195 }, box: { x: 85, z: 190, w: 50, d: 40, floors: 4 }, teaches: true, hangout: false },
  { id: 'blockC', name: 'Block C', aliases: ['block c', 'c block'], door: { x: 312, z: 90 }, box: { x: 345, z: 85, w: 56, d: 40, floors: 6 }, teaches: true, hangout: false },
  { id: 'labs', name: 'Science Labs', aliases: ['science labs', 'labs', 'lab'], door: { x: 320, z: 215 }, box: { x: 346, z: 214, w: 44, d: 26, floors: 3 }, teaches: true, hangout: false },
  { id: 'canteen', name: 'Cafeteria', aliases: ['cafeteria', 'canteen', 'cafe', 'mess'], door: { x: 250, z: 212 }, box: { x: 250, z: 227, w: 40, d: 24, floors: 1 }, teaches: false, hangout: true },
  { id: 'commons', name: 'Learning Commons', aliases: ['learning commons', 'commons'], door: { x: 119, z: 255 }, box: { x: 93, z: 258, w: 46, d: 30, floors: 2 }, teaches: false, hangout: true },
  { id: 'health', name: 'Health Centre', aliases: ['health centre', 'health center', 'clinic'], door: { x: 320, z: 262 }, box: { x: 342, z: 262, w: 34, d: 24, floors: 1 }, teaches: false, hangout: false },
  { id: 'hall', name: 'Main Hall', aliases: ['main hall', 'auditorium', 'hall'], door: { x: 210, z: 80 }, box: { x: 210, z: 60, w: 76, d: 32, floors: 2 }, teaches: true, hangout: false },
  { id: 'football', name: 'Football Ground', aliases: ['football ground', 'football field', 'football pitch', 'football'], door: { x: 165, z: 3 }, box: null, ground: { x: 165, z: -35, w: 90, d: 56 }, teaches: false, hangout: false },
  { id: 'badminton', name: 'Badminton Courts', aliases: ['badminton courts', 'badminton court', 'badminton'], door: { x: 290, z: 1 }, box: null, ground: { x: 290, z: -22, w: 54, d: 28 }, teaches: false, hangout: false },
]
export const placeById = Object.fromEntries(PLACES.map((p) => [p.id, p])) as Record<PlaceId, Place>

/** Public, visible places where a coaching session may happen. */
export const MEETING_PLACES: PlaceId[] = ['commons', 'library', 'canteen']

const JUNCTIONS: Record<string, Point> = {
  south: { x: 210, z: 255 }, plaza: { x: 210, z: 200 }, west: { x: 135, z: 200 }, northWest: { x: 135, z: 100 },
  north: { x: 210, z: 100 }, northEast: { x: 290, z: 100 }, east: { x: 290, z: 200 }, southEast: { x: 290, z: 255 },
  southWest: { x: 135, z: 255 }, canteenTurn: { x: 250, z: 200 }, rampTop: { x: 355, z: 150 },
  sportsWest: { x: 135, z: 14 }, footballTurn: { x: 165, z: 14 }, sportsEast: { x: 290, z: 14 },
}
export const NODES: Record<string, Point> = { ...JUNCTIONS, ...Object.fromEntries(PLACES.map((p) => [p.id, p.door])) }

export type ClosureId = 'ramp' | 'avenue'
export type Edge = { a: string; b: string; stairs?: boolean; closure?: ClosureId }
export const EDGES: Edge[] = [
  { a: 'gate', b: 'south' }, { a: 'south', b: 'plaza' }, { a: 'plaza', b: 'library' },
  { a: 'plaza', b: 'west', closure: 'avenue' }, { a: 'west', b: 'northWest' }, { a: 'northWest', b: 'north' },
  { a: 'north', b: 'northEast' }, { a: 'plaza', b: 'canteenTurn' }, { a: 'canteenTurn', b: 'east' },
  { a: 'east', b: 'northEast', stairs: true },
  { a: 'east', b: 'rampTop', closure: 'ramp' }, { a: 'rampTop', b: 'northEast', closure: 'ramp' },
  { a: 'south', b: 'southEast' }, { a: 'southEast', b: 'east' }, { a: 'south', b: 'southWest' }, { a: 'southWest', b: 'west' },
  { a: 'northWest', b: 'blockA' }, { a: 'west', b: 'blockB' }, { a: 'northEast', b: 'blockC' }, { a: 'east', b: 'labs' },
  { a: 'canteenTurn', b: 'canteen' }, { a: 'southWest', b: 'commons' }, { a: 'southEast', b: 'health' }, { a: 'north', b: 'hall' },
  { a: 'northWest', b: 'sportsWest' }, { a: 'sportsWest', b: 'footballTurn' }, { a: 'footballTurn', b: 'sportsEast' }, { a: 'sportsEast', b: 'northEast' },
  { a: 'footballTurn', b: 'football' }, { a: 'sportsEast', b: 'badminton' },
]

export type Route = { metres: number; points: Point[]; usesStairs: boolean }
export const WALK_SPEED = 75 // metres a minute
export const ASSISTED_SPEED = 45

const INDEX = Object.fromEntries(PLACES.map((p, i) => [p.id, i])) as Record<PlaceId, number>
const key = (from: PlaceId, to: PlaceId, stepFree: boolean) => ((stepFree ? PLACES.length : 0) + INDEX[from]) * PLACES.length + INDEX[to]

/** Shortest walking routes between all places (Dijkstra), recalculated when a path closes. */
export class Routes {
  private table: (Route | null)[] = []
  private walk: number[] = []
  private assisted: number[] = []
  readonly closed: ReadonlySet<ClosureId>

  constructor(closed: ReadonlySet<ClosureId> = new Set()) {
    this.closed = closed
    for (const stepFree of [false, true]) for (const p of PLACES) this.fill(p.id, stepFree)
    this.walk = this.table.map((r) => (r ? Math.ceil(r.metres / WALK_SPEED) : Infinity))
    this.assisted = this.table.map((r) => (r ? Math.ceil(r.metres / ASSISTED_SPEED) : Infinity))
  }

  private fill(from: PlaceId, stepFree: boolean) {
    const dist = new Map<string, number>([[from, 0]])
    const prev = new Map<string, Edge>()
    const open = new Set(Object.keys(NODES))
    while (open.size) {
      let at = ''
      let best = Infinity
      for (const n of open) {
        const d = dist.get(n) ?? Infinity
        if (d < best) { best = d; at = n }
      }
      if (!at) break
      open.delete(at)
      for (const e of EDGES) {
        if ((e.a !== at && e.b !== at) || (stepFree && e.stairs) || (e.closure && this.closed.has(e.closure))) continue
        const to = e.a === at ? e.b : e.a
        const d = best + Math.hypot(NODES[to].x - NODES[at].x, NODES[to].z - NODES[at].z)
        if (d < (dist.get(to) ?? Infinity)) { dist.set(to, d); prev.set(to, e) }
      }
    }
    for (const p of PLACES) {
      const metres = dist.get(p.id)
      if (metres === undefined) { this.table[key(from, p.id, stepFree)] = null; continue }
      const points: Point[] = [NODES[p.id]]
      let at: string = p.id
      let usesStairs = false
      while (at !== from) {
        const e = prev.get(at)!
        usesStairs ||= !!e.stairs
        at = e.a === at ? e.b : e.a
        points.unshift(NODES[at])
      }
      this.table[key(from, p.id, stepFree)] = { metres, points, usesStairs }
    }
  }

  get(from: PlaceId, to: PlaceId, stepFree = false): Route | null {
    return this.table[key(from, to, stepFree)]
  }

  /** Whole minutes to walk, rounded up. Infinity when there is no open route. */
  minutes(from: PlaceId, to: PlaceId, opts: { stepFree?: boolean; assisted?: boolean } = {}): number {
    return (opts.assisted ? this.assisted : this.walk)[key(from, to, !!opts.stepFree)]
  }
}

export function pointAlong(points: Point[], fraction: number): Point {
  const lens = points.slice(1).map((p, i) => Math.hypot(p.x - points[i].x, p.z - points[i].z))
  let left = Math.max(0, Math.min(1, fraction)) * lens.reduce((a, b) => a + b, 0)
  for (let i = 0; i < lens.length; i++) {
    if (left <= lens[i]) {
      const f = lens[i] ? left / lens[i] : 0
      return { x: points[i].x + (points[i + 1].x - points[i].x) * f, z: points[i].z + (points[i + 1].z - points[i].z) * f }
    }
    left -= lens[i]
  }
  return points[points.length - 1]
}
