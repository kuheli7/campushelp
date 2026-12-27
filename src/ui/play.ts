import * as THREE from 'three'
import { placeById, type PlaceId } from '../engine/campus'

/** What people do at the places where you can see them: a football match, badminton games, and lunch at the cafeteria. */
export const PITCH = placeById.football.ground!
export const COURTS = placeById.badminton.ground!
// Courts are drawn a little larger than life, to suit the students.
export const COURT = { count: 4, gap: 13, w: 9, d: 20, net: 2.6 }
export const courtX = (i: number) => COURTS.x + (i - (COURT.count - 1) / 2) * COURT.gap
export const TABLES = [231, 238.6, 246.2, 253.8, 261.4, 269].map((x) => ({ x, z: 246 })).concat([[223, 218], [222, 228], [223, 238], [277, 218], [278, 228], [277, 238]].map(([x, z]) => ({ x, z })))

const BIBS = [0xf4f1ea, 0x2456a6]
const PLAYERS = 14
type Spot = { x: number; z: number; turn: number; shirt?: number }
const facing = (x: number, z: number, cx: number, cz: number) => Math.atan2(cx - x, cz - z)

export class Play {
  private slots = new Map<PlaceId, Map<number, number>>([['football', new Map()], ['badminton', new Map()], ['canteen', new Map()]])
  private ball: THREE.Mesh
  private shuttles: THREE.InstancedMesh
  private m = new THREE.Matrix4()
  private clock = 0

  constructor(scene: THREE.Object3D) {
    const white = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.6 })
    this.ball = new THREE.Mesh(new THREE.SphereGeometry(0.5, 14, 10), white)
    this.shuttles = new THREE.InstancedMesh(new THREE.ConeGeometry(0.28, 0.5, 8), white, COURT.count)
    this.shuttles.frustumCulled = false
    scene.add(this.ball, this.shuttles)
  }

  /** Give everyone who has arrived a place to stand, and keep it theirs until they leave. */
  update(here: Map<PlaceId, number[]>, dt: number) {
    this.clock += dt
    for (const [place, slots] of this.slots) {
      const ids = here.get(place) ?? []
      const now = new Set(ids)
      for (const id of slots.keys()) if (!now.has(id)) slots.delete(id)
      const taken = new Set(slots.values())
      let next = 0
      for (const id of ids) {
        if (slots.has(id)) continue
        while (taken.has(next)) next++
        slots.set(id, next)
        taken.add(next)
      }
    }
    this.moveBall()
    this.moveShuttles()
  }

  spot(place: PlaceId, id: number): Spot | null {
    const slot = this.slots.get(place)?.get(id)
    if (slot === undefined) return null
    return place === 'football' ? this.footballer(slot) : place === 'badminton' ? this.badminton(slot) : this.table(slot)
  }

  private footballer(slot: number): Spot {
    const { x, z, w, d } = PITCH
    if (slot >= PLAYERS) { // watching from the near touchline, in twos and threes
      const i = slot - PLAYERS
      const px = x - w / 2 + 6 + ((Math.floor(i / 3) * 10) % (w - 10)) + (i % 3) * 1.7
      const pz = z + d / 2 + 2.4 + Math.floor(i / 27) * 2
      return { x: px, z: pz, turn: Math.PI }
    }
    const team = slot % 2
    const side = team ? 1 : -1
    const n = Math.floor(slot / 2)
    const t = this.clock
    if (n === 6) { // the last to arrive goes in goal
      const pz = z + Math.sin(t * 0.6 + team) * 2.5
      return { x: x + side * (w / 2 - 2.5), z: pz, turn: (-side * Math.PI) / 2, shirt: 0x3f8f5a }
    }
    const homeX = x + side * [6, 26, 13, 31, 4, 19][n]
    const homeZ = z + [-3, 4, 15, -14, -19, 20][n]
    // Everyone drifts towards the end where the ball is, plus their own running about.
    const px = homeX + Math.sin(t * 0.23) * 9 + Math.sin(t * 0.41 + slot * 2.1) * 5
    const pz = homeZ + Math.cos(t * 0.37 + slot * 1.3) * 5
    return { x: px, z: pz, turn: facing(px, pz, this.ball.position.x, this.ball.position.z), shirt: BIBS[team] }
  }

  /** The ball is passed from player to player, with a short pause at each one's feet. */
  private moveBall() {
    const on = [...this.slots.get('football')!.values()].filter((s) => s < 12).sort((a, b) => a - b)
    this.ball.visible = on.length > 0
    if (!on.length) return
    const beat = this.clock / 1.9
    const k = Math.floor(beat)
    const pick = (i: number) => this.footballer(on[(i * 5 + ((i * i) % 3)) % on.length])
    const a = pick(k)
    const b = pick(k + 1)
    const f = Math.max(0, Math.min(1, (beat - k - 0.35) / 0.65))
    this.ball.position.set(a.x + (b.x - a.x) * f, 0.85 + Math.sin(f * Math.PI) * 2.2 * (k % 3 === 0 ? 1 : 0.1), a.z + (b.z - a.z) * f + 0.9)
  }

  /** Slots fill as pairs, one on each side of the net: singles on every court first, then doubles. */
  private badminton(slot: number): Spot {
    const court = Math.floor(slot / 2) % COURT.count
    const side = slot % 2 ? 1 : -1
    if (slot >= COURT.count * 4) {
      const i = slot - COURT.count * 4
      return { x: COURTS.x - COURTS.w / 2 + 3 + (i % 24) * 2.1, z: COURTS.z + COURTS.d / 2 + 2, turn: Math.PI }
    }
    const partner = slot >= COURT.count * 2 ? 1 : -1
    const t = this.clock
    const doubles = this.taken('badminton', slot + (partner > 0 ? -1 : 1) * COURT.count * 2)
    const playing = this.taken('badminton', slot ^ 1)
    const x = courtX(court) + (doubles ? partner * 2.2 : 0) + (playing ? Math.sin(t * 1.3 + slot * 2.4) * (doubles ? 1.1 : 2.2) : 0)
    const z = COURTS.z + side * (5.6 + (playing ? Math.sin(t * 0.9 + slot * 1.7) * 1.8 : 0))
    return { x, z, turn: side > 0 ? Math.PI : 0 }
  }
  private taken(place: PlaceId, slot: number) { return [...this.slots.get(place)!.values()].includes(slot) }

  private moveShuttles() {
    this.shuttles.count = 0
    for (let c = 0; c < COURT.count; c++) {
      if (!this.taken('badminton', c * 2) || !this.taken('badminton', c * 2 + 1)) continue
      const a = this.badminton(c * 2)
      const b = this.badminton(c * 2 + 1)
      const beat = this.clock / 1.15 + c * 0.37
      const f = Math.floor(beat) % 2 ? 1 - (beat % 1) : beat % 1
      const y = 3 + Math.sin((beat % 1) * Math.PI) * 4
      this.shuttles.setMatrixAt(this.shuttles.count++, this.m.makeTranslation(a.x + (b.x - a.x) * f, y, a.z + (b.z - a.z) * f))
    }
    this.shuttles.instanceMatrix.needsUpdate = true
  }

  private table(slot: number): Spot | null {
    const i = Math.floor(slot / 3)
    if (i >= TABLES.length) return null
    const { x: cx, z: cz } = TABLES[(i * 5) % TABLES.length]
    const angle = ((slot % 3) / 3) * Math.PI * 2 + i
    const x = cx + Math.cos(angle) * 2
    const z = cz + Math.sin(angle) * 2
    return { x, z, turn: facing(x, z, cx, cz) }
  }
}
