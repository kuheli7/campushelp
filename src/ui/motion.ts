/** One student to draw. `turn` is the way they face when standing still. */
export type Look = { id: number; x: number; z: number; turn?: number; scale: number; role?: number; shirt?: number }

type State = { x: number; z: number; turn: number; moved: number; seen: number }

export type Pose = Look & { turn: number; swing: number }

/** The follow camera, labels and renderer all use the same smoothed positions. */
export class Motion {
  private state: State[]
  private latest = -2

  constructor(count: number) {
    this.state = Array.from({ length: count }, () => ({ x: 0, z: 0, turn: 0, moved: 0, seen: -1 }))
  }

  /** Where a student is on screen right now, after smoothing. */
  at(id: number): { x: number; z: number } | null {
    return this.state[id].seen === this.latest ? this.state[id] : null
  }

  update(looks: Look[], time: number, dt: number): Pose[] {
    const ease = 1 - Math.exp(-dt * 7)
    this.latest = time
    return looks.map((look) => {
      const { id, x, z, turn } = look
      const now = this.state[id]
      const far = Math.hypot(x - now.x, z - now.z)
      const fresh = now.seen < 0 || time - now.seen > 400 || far > 45
      const px = fresh ? x : now.x + (x - now.x) * ease
      const pz = fresh ? z : now.z + (z - now.z) * ease
      const step = Math.hypot(px - now.x, pz - now.z)
      let goal = now.turn
      if (!fresh && step > dt * 0.6) { goal = Math.atan2(px - now.x, pz - now.z); now.moved = time } else if (turn !== undefined && time - now.moved > 250) goal = turn
      const spin = Math.atan2(Math.sin(goal - now.turn), Math.cos(goal - now.turn))
      now.turn = fresh ? goal : now.turn + spin * ease
      now.x = px
      now.z = pz
      now.seen = time

      const walking = time - now.moved < 180
      const swing = walking ? Math.sin(time * 0.0085 + id * 1.7) * 0.5 : 0
      return { ...look, x: px, z: pz, turn: now.turn, swing }
    })
  }
}
