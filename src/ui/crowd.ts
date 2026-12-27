import * as THREE from 'three'
import type { Parts } from './campusModel'

/** One student to draw. `turn` is the way they face when standing still. */
export type Look = { id: number; x: number; z: number; turn?: number; scale: number; role?: number; shirt?: number }

const SHIRTS = [0x3f5f86, 0x7a8b99, 0xd8d3c6, 0x6d4c5e, 0x4d6b57, 0xb8863b, 0x2f3a4a, 0x9a5b4a, 0xc9ced3, 0x55738f]
const TROUSERS = [0x2b3140, 0x3c4657, 0x5a5147, 0x1f242c, 0x6a7280]
const SKIN = [0x8d5a3b, 0xa9714b, 0xc08a60, 0x70442c, 0xd3a37c]
const BAGS = [0x2d3b4f, 0x5b4636, 0x38503f, 0x6b2f35, 0x23262b]
const HAIR = [0x17120f, 0x241a14, 0x0f0d0d]
const HIP = { x: 0.091, y: 0.91 }

type Part = 'torso' | 'skin' | 'short' | 'long' | 'bag' | 'left' | 'right' | 'ring' | 'shade'
type State = { x: number; z: number; turn: number; moved: number; seen: number }

/** All the students, drawn as instanced body parts. Only people who are outdoors are sent to the graphics card. */
export class Crowd {
  private parts: Record<Part, THREE.InstancedMesh>
  private state: State[]
  private latest = -2
  private longHair: boolean[]
  private body = new THREE.Matrix4()
  private m = new THREE.Matrix4()
  private size = new THREE.Vector3()
  private colour = new THREE.Color()

  /** `longHair` says who has long hair, one entry per student. */
  constructor(scene: THREE.Object3D, parts: Parts, longHair: boolean[]) {
    const count = longHair.length
    this.longHair = longHair
    const make = (geo: THREE.BufferGeometry, material: THREE.Material) => {
      const mesh = new THREE.InstancedMesh(geo, material, count)
      mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(count * 3).fill(1), 3)
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
      mesh.frustumCulled = false
      mesh.count = 0
      scene.add(mesh)
      return mesh
    }
    const part = (name: string) => make(parts[name].geometry, parts[name].material.clone())
    // A soft blob on the ground instead of a real shadow, so the shadow map never has to be redrawn for people.
    const shade = new THREE.CircleGeometry(0.42, 14).rotateX(-Math.PI / 2).scale(1.5, 1, 0.8).translate(0.43, 0, 0) // stretched along x, then turned away from the sun
    this.parts = {
      torso: part('person_torso'), skin: part('person_skin'), short: part('hair_short'), long: part('hair_long'),
      bag: part('person_bag'), left: part('person_leg_left'), right: part('person_leg_right'),
      ring: make(new THREE.RingGeometry(0.52, 0.72, 28).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ toneMapped: false })),
      shade: make(shade, new THREE.MeshBasicMaterial({ color: 0x1c2a14, transparent: true, opacity: 0.34, depthWrite: false })),
    }
    this.state = Array.from({ length: count }, () => ({ x: 0, z: 0, turn: 0, moved: 0, seen: -1 }))
  }

  /** Where a student is on screen right now, after smoothing. */
  at(id: number): { x: number; z: number } | null {
    return this.state[id].seen === this.latest ? this.state[id] : null
  }

  private put(part: Part, matrix: THREE.Matrix4, colour?: number) {
    const mesh = this.parts[part]
    const i = mesh.count++
    mesh.setMatrixAt(i, matrix)
    if (colour !== undefined) mesh.setColorAt(i, this.colour.setHex(colour))
  }

  update(looks: Look[], time: number, dt: number, height: number, shadowAngle: number) {
    for (const mesh of Object.values(this.parts)) mesh.count = 0
    const ease = 1 - Math.exp(-dt * 7)
    this.latest = time
    for (const { id, x, z, turn, scale: s, role, shirt } of looks) {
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
      this.body.makeRotationY(now.turn).scale(this.size.set(s, s, s)).setPosition(px, height + Math.abs(swing) * 0.05 * s, pz)
      const trousers = TROUSERS[(id * 11) % TROUSERS.length]
      this.put('torso', this.body, role ?? shirt ?? SHIRTS[(id * 13) % SHIRTS.length])
      this.put('skin', this.body, SKIN[(id * 7) % SKIN.length])
      this.put(this.longHair[id] ? 'long' : 'short', this.body, HAIR[id % HAIR.length])
      if (id % 3) this.put('bag', this.body, BAGS[(id * 5) % BAGS.length])
      this.put('left', this.m.makeRotationX(swing).setPosition(HIP.x, HIP.y, 0).premultiply(this.body), trousers)
      this.put('right', this.m.makeRotationX(-swing).setPosition(-HIP.x, HIP.y, 0).premultiply(this.body), trousers)
      this.put('shade', this.m.makeRotationY(shadowAngle).scale(this.size.set(s, 1, s)).setPosition(px, height + 0.06, pz))
      if (role !== undefined) this.put('ring', this.m.makeScale(s, s, s).setPosition(px, height + 0.25, pz), role)
    }
    for (const mesh of Object.values(this.parts)) {
      mesh.instanceMatrix.clearUpdateRanges()
      mesh.instanceMatrix.addUpdateRange(0, mesh.count * 16)
      mesh.instanceMatrix.needsUpdate = true
      mesh.instanceColor!.clearUpdateRanges()
      mesh.instanceColor!.addUpdateRange(0, mesh.count * 3)
      mesh.instanceColor!.needsUpdate = true
    }
  }
}
