import * as THREE from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { EDGES, NODES, PLACES, placeById, type Box, type ClosureId, type PlaceId, type Point } from '../engine/campus'
import { makeRng, type Rng } from '../engine/rng'
import { FLOOR } from './buildings'
import { COURT, courtX, COURTS, PITCH, TABLES } from './play'

/** Everything on the campus that stands still. Textures are drawn in code, so no image files are needed. */
const BAY = 5 // metres between windows
const BOUNDS = { left: 14, right: 410, top: -84, bottom: 306 }

type Style = 'brick' | 'plaster' | 'glass' | 'low'
const STYLE: Partial<Record<PlaceId, Style>> = { blockA: 'brick', blockB: 'brick', blockC: 'plaster', labs: 'plaster', library: 'glass', hall: 'plaster', commons: 'brick', canteen: 'low', health: 'low' }

export type Parts = Record<string, { geometry: THREE.BufferGeometry; material: THREE.MeshStandardMaterial }>

/** The trees and students, modelled in Blender by blender/make_assets.py. */
export async function loadParts(glb: ArrayBuffer): Promise<Parts> {
  const gltf = await new GLTFLoader().parseAsync(glb, `${import.meta.env.BASE_URL}models/`)
  const parts: Parts = {}
  gltf.scene.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return
    const material = o.material as THREE.MeshStandardMaterial
    if (material.alphaTest > 0) {
      material.alphaTest = 0.35
      material.roughness = 1
      // Leaves are flat cards. Light both sides from the outside of the crown, or the backs show up as pale specks.
      material.onBeforeCompile = (shader) => {
        shader.fragmentShader = shader.fragmentShader.replace('#include <normal_fragment_begin>', THREE.ShaderChunk.normal_fragment_begin.replace(/gl_FrontFacing \? 1\.0 : - ?1\.0/, '1.0'))
      }
    }
    parts[o.name] = { geometry: o.geometry, material }
  })
  return parts
}

// ---------- textures ----------

type Paint = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D

function canvas(size: number, draw: (g: Paint, s: number) => void, colour = true) {
  const c = typeof document === 'undefined' ? new OffscreenCanvas(size, size) : Object.assign(document.createElement('canvas'), { width: size, height: size })
  draw(c.getContext('2d')!, size)
  const t = new THREE.CanvasTexture(c)
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  t.anisotropy = 8
  if (colour) t.colorSpace = THREE.SRGBColorSpace
  return t
}

function speckle(g: Paint, s: number, rng: Rng, n: number, colours: string[], max: number) {
  for (let i = 0; i < n; i++) {
    g.fillStyle = rng.pick(colours)
    const r = 0.5 + rng.next() * max
    g.fillRect(rng.next() * s, rng.next() * s, r, r)
  }
}

/** Four bays by four floors, so neighbouring windows differ: some have blinds, some have lights on. */
function facade(style: Style, rng: Rng) {
  const S = 1024
  const cell = S / 4
  const windows = Array.from({ length: 16 }, () => ({ blind: rng.chance(0.35) ? 0.2 + rng.next() * 0.5 : 0, lit: rng.chance(0.15) }))
  const each = (f: (x: number, y: number, w: number, h: number, i: number) => void) => {
    const [mx, my, mh] = style === 'glass' ? [0.03, 0.1, 0.84] : [0.17, 0.22, 0.52]
    for (let i = 0; i < 16; i++) f((i % 4) * cell + cell * mx, Math.floor(i / 4) * cell + cell * my, cell * (1 - 2 * mx), cell * mh, i)
  }
  const map = canvas(S, (g) => {
    g.fillStyle = { brick: '#a5573f', plaster: '#e4dbc8', glass: '#cfd3d4', low: '#e9e0cc' }[style]
    g.fillRect(0, 0, S, S)
    if (style === 'brick') {
      for (let y = 0; y < 128; y++) for (let x = -1; x < 32; x++) {
        g.fillStyle = `hsl(${12 + rng.next() * 8} ${38 + rng.next() * 12}% ${36 + rng.next() * 12}%)`
        g.fillRect(x * 32 + (y % 2) * 16 + 1, y * 8 + 1, 30, 6)
      }
    } else speckle(g, S, rng, 9000, ['#00000008', '#ffffff14', '#7a6a4a0c'], 4)
    // Faint rain streaks under each slab, as on real plaster.
    if (style !== 'glass') for (let i = 0; i < 120; i++) { g.fillStyle = '#3a30200b'; g.fillRect(rng.next() * S, Math.floor(rng.next() * 4) * cell, 2 + rng.next() * 6, cell * (0.2 + rng.next() * 0.5)) }
    each((x, y, w, h, i) => {
      g.fillStyle = style === 'glass' ? '#5a646c' : '#f1ede2'
      g.fillRect(x - 6, y - 6, w + 12, h + 12)
      const sky = g.createLinearGradient(0, y, 0, y + h)
      if (windows[i].lit) { sky.addColorStop(0, '#c9b78c'); sky.addColorStop(1, '#7d6f55') } else { sky.addColorStop(0, '#6f8ea3'); sky.addColorStop(1, '#263745') }
      g.fillStyle = sky
      g.fillRect(x, y, w, h)
      if (windows[i].blind) { g.fillStyle = '#d9d4c6'; g.fillRect(x, y, w, h * windows[i].blind) }
      g.fillStyle = style === 'glass' ? '#5a646c' : '#e6e1d4'
      g.fillRect(x + w / 2 - 3, y, 6, h)
      g.fillRect(x, y + h * 0.3, w, 5)
      g.fillStyle = '#00000038'
      g.fillRect(x, y, w, 9)
    })
  })
  // Green is roughness and blue is metalness: glass is smooth and reflects the sky, walls are not.
  const surface = canvas(S, (g) => {
    g.fillStyle = 'rgb(0 235 0)'
    g.fillRect(0, 0, S, S)
    each((x, y, w, h, i) => { g.fillStyle = 'rgb(0 30 150)'; const top = h * windows[i].blind; g.fillRect(x, y + top, w, h - top) })
  }, false)
  return new THREE.MeshStandardMaterial({ map, roughnessMap: surface, metalnessMap: surface, metalness: 1, roughness: 1 })
}

function plain(colour: string, specks: string[], rng: Rng, opts: { lines?: number; n?: number; rough?: number } = {}) {
  return new THREE.MeshStandardMaterial({
    roughness: opts.rough ?? 0.92,
    map: canvas(512, (g, s) => {
      g.fillStyle = colour
      g.fillRect(0, 0, s, s)
      speckle(g, s, rng, opts.n ?? 9000, specks, 3)
      if (!opts.lines) return
      const step = s / opts.lines
      for (let y = 0; y < opts.lines; y++) for (let x = 0; x < opts.lines; x++) {
        g.fillStyle = rng.chance(0.5) ? '#ffffff12' : '#0000000d'
        g.fillRect(x * step + (y % 2) * step * 0.5, y * step, step, step)
        g.strokeStyle = '#5b51424a'
        g.strokeRect(x * step + (y % 2) * step * 0.5, y * step, step, step)
      }
    }),
  })
}

// ---------- geometry ----------

/** A box whose texture keeps its real-world size on every side. `tile` is metres per texture repeat. */
function tiledBox(w: number, h: number, d: number, tileX: number, tileY = tileX) {
  const geo = new THREE.BoxGeometry(w, h, d)
  const uv = geo.attributes.uv
  const size = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]]
  for (let i = 0; i < uv.count; i++) {
    const [a, b] = size[Math.floor(i / 4)]
    uv.setXY(i, (uv.getX(i) * a) / tileX, (uv.getY(i) * b) / tileY)
  }
  return geo
}

/** Collects pieces and joins those that share a material, which keeps the number of draw calls small. */
class Kit {
  private parts = new Map<THREE.Material, THREE.BufferGeometry[]>()
  add(material: THREE.Material, geo: THREE.BufferGeometry, x: number, y: number, z: number, turn = 0) {
    const g = geo.index ? geo.toNonIndexed() : geo
    if (turn) g.rotateY(turn)
    g.translate(x, y, z)
    const list = this.parts.get(material)
    if (list) list.push(g)
    else this.parts.set(material, [g])
  }
  build(into: THREE.Object3D) {
    for (const [material, list] of this.parts) {
      const mesh = new THREE.Mesh(mergeGeometries(list), material)
      mesh.castShadow = mesh.receiveShadow = true
      into.add(mesh)
    }
  }
}

export function ribbon(a: Point, b: Point, width: number, height: number, tile = 8) {
  const len = Math.hypot(b.x - a.x, b.z - a.z)
  return { geo: tiledBox(len + width, height, width, tile), x: (a.x + b.x) / 2, z: (a.z + b.z) / 2, turn: -Math.atan2(b.z - a.z, b.x - a.x) }
}

export type CampusModel = { closures: Map<ClosureId, THREE.Object3D>; lamps: THREE.MeshStandardMaterial }

export function buildCampus(scene: THREE.Object3D): CampusModel {
  const rng = makeRng(42)
  const kit = new Kit()
  const std = (color: number, roughness = 0.8, metalness = 0) => new THREE.MeshStandardMaterial({ color, roughness, metalness })
  const mat = {
    wall: { brick: facade('brick', rng), plaster: facade('plaster', rng), glass: facade('glass', rng), low: facade('low', rng) },
    trim: plain('#efe8d8', ['#0000000a', '#ffffff18'], rng),
    roof: plain('#a9a69d', ['#00000014', '#ffffff14', '#6b675c18'], rng),
    tiles: plain('#a8492f', ['#00000016', '#ffffff10'], rng, { lines: 16 }),
    paving: plain('#cdbfa6', ['#00000010', '#ffffff18'], rng, { lines: 8 }),
    concrete: plain('#b9b6ae', ['#00000012', '#ffffff14'], rng, { lines: 2 }),
    asphalt: plain('#4a4b4d', ['#ffffff10', '#00000020'], rng),
    grass: plain('#6f8d47', ['#4d6b2e55', '#8fae5c44', '#5d7c3a55', '#a7b36a30'], rng, { n: 42000, rough: 1 }),
    steel: std(0x8b9196, 0.35, 0.8), tank: std(0x1d1f22, 0.55), solar: std(0x14233f, 0.2, 0.5), dark: std(0x2f3338, 0.6), wood: std(0x7a5533, 0.85), hedge: std(0x46682f, 1), line: std(0xe8e6dc),
    umbrella: std(0xf0e4c8),
    turf: stripes(rng), court: std(0x2f7d5b, 0.75), surround: std(0x2f6276, 0.85), net: netting(),
  }

  buildGround(scene, kit, mat)
  for (const p of PLACES) if (p.box) building(kit, mat, p.id, p.box, p.door, rng)
  gate(kit, mat)
  const closures = buildPaths(scene, kit, mat)
  const lamps = new THREE.MeshStandardMaterial({ color: 0xfff6df, emissive: 0xffdd9a, emissiveIntensity: 0.35 })
  furniture(kit, mat, lamps)
  footballGround(kit, mat)
  badmintonCourts(kit, mat)
  cafeteria(kit, mat)
  kit.build(scene)
  return { closures, lamps }
}

type Mats = { wall: Record<Style, THREE.Material> } & Record<'trim' | 'roof' | 'tiles' | 'paving' | 'concrete' | 'asphalt' | 'grass' | 'steel' | 'tank' | 'solar' | 'dark' | 'wood' | 'hedge' | 'line' | 'umbrella' | 'turf' | 'court' | 'surround' | 'net', THREE.Material>

function buildGround(scene: THREE.Object3D, kit: Kit, mat: Mats) {
  const geo = new THREE.PlaneGeometry(3200, 3200).rotateX(-Math.PI / 2)
  const uv = geo.attributes.uv
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 128, uv.getY(i) * 128)
  const ground = new THREE.Mesh(geo, mat.grass)
  ground.position.set(212, 0, 158)
  ground.receiveShadow = true
  scene.add(ground)
  // The road outside the gate.
  kit.add(mat.asphalt, tiledBox(3000, 0.2, 14, 12), 212, 0.02, 322)
  for (let x = -600; x < 1000; x += 12) kit.add(mat.line, new THREE.BoxGeometry(5, 0.1, 0.3), x, 0.16, 322)
  kit.add(mat.asphalt, tiledBox(16, 0.2, 16, 12), 210, 0.05, 308)
  // Boundary wall, open at the gate.
  const { left, right, top, bottom } = BOUNDS
  const wall = (x1: number, z1: number, x2: number, z2: number) => {
    const len = Math.hypot(x2 - x1, z2 - z1)
    const turn = -Math.atan2(z2 - z1, x2 - x1)
    kit.add(mat.trim, tiledBox(len, 2.2, 0.5, 8), (x1 + x2) / 2, 1.1, (z1 + z2) / 2, turn)
    kit.add(mat.tiles, tiledBox(len, 0.35, 0.9, 8), (x1 + x2) / 2, 2.35, (z1 + z2) / 2, turn)
  }
  wall(left, top, right, top)
  wall(left, top, left, bottom)
  wall(right, top, right, bottom)
  wall(left, bottom, 199, bottom)
  wall(221, bottom, right, bottom)
}

function building(kit: Kit, mat: Mats, id: PlaceId, { x, z, w, d, floors }: Box, door: Point, rng: Rng) {
  const style = STYLE[id]!
  const h = floors * FLOOR
  const put = (m: THREE.Material, bw: number, bh: number, bd: number, px: number, py: number, pz: number, tile = 8) => kit.add(m, tiledBox(bw, bh, bd, tile), x + px, py, z + pz)

  // Whole bays on both sides, so no window is cut at a corner.
  const body = new THREE.BoxGeometry(w, h, d)
  const uv = body.attributes.uv
  for (let i = 0; i < uv.count; i++) uv.setXY(i, (uv.getX(i) * Math.round((i < 8 ? d : w) / BAY)) / 4, (uv.getY(i) * floors) / 4)
  kit.add(mat.wall[style], body, x, h / 2 + 0.5, z)
  put(mat.concrete, w + 1.6, 0.6, d + 1.6, 0, 0.3, 0)

  // Real depth: a sunshade over each row of windows and columns between bays.
  for (let f = 1; f <= floors; f++) put(mat.trim, w + 1.5, 0.28, d + 1.5, 0, f * FLOOR + 0.38, 0)
  if (style !== 'glass') {
    const across = Math.round(w / BAY)
    const deep = Math.round(d / BAY)
    for (let i = 0; i <= across; i += 2) for (const s of [-1, 1]) put(mat.trim, 0.7, h, 0.9, -w / 2 + (i * w) / across, h / 2 + 0.5, (s * d) / 2)
    for (let i = 0; i <= deep; i += 2) for (const s of [-1, 1]) put(mat.trim, 0.9, h, 0.7, (s * w) / 2, h / 2 + 0.5, -d / 2 + (i * d) / deep)
  }

  const top = h + 0.5
  if (id === 'hall' || id === 'canteen') {
    const rise = id === 'hall' ? 8 : 4
    const shape = new THREE.Shape([new THREE.Vector2(-d / 2 - 2, 0), new THREE.Vector2(d / 2 + 2, 0), new THREE.Vector2(0, rise)])
    const gable = new THREE.ExtrudeGeometry(shape, { depth: w + 3, bevelEnabled: false })
    const guv = gable.attributes.uv
    for (let i = 0; i < guv.count; i++) guv.setXY(i, guv.getX(i) / 8, guv.getY(i) / 8)
    gable.translate(0, 0, -(w + 3) / 2)
    kit.add(mat.tiles, gable, x, top, z, Math.PI / 2)
  } else {
    put(mat.roof, w - 0.8, 0.3, d - 0.8, 0, top + 0.1, 0, 10)
    for (const s of [-1, 1]) { put(mat.trim, w + 0.4, 1.3, 0.4, 0, top + 0.6, (s * d) / 2); put(mat.trim, 0.4, 1.3, d + 0.4, (s * w) / 2, top + 0.6, 0) }
    // Stairhead, water tanks, air-conditioning units and solar panels.
    const sx = -w / 2 + 7
    const sz = -d / 2 + 6
    put(mat.trim, 7, 3, 6, sx, top + 1.5, sz)
    put(mat.concrete, 8, 0.3, 7, sx, top + 3.1, sz)
    for (let i = 0; i < Math.min(4, floors); i++) kit.add(mat.tank, new THREE.CylinderGeometry(1.1, 1.2, 2.2, 14), x + sx + 6 + i * 3, top + 1.4, z + sz)
    for (let i = 0; i < 4; i++) put(mat.steel, 1.8, 1.2, 1.2, w / 2 - 4 - (i % 2) * 3, top + 0.8, -d / 2 + 4 + Math.floor(i / 2) * 3)
    if (floors >= 3) for (let r = 0; r < 3; r++) for (let c = 0; c < Math.floor((w - 12) / 4.6); c++) {
      const panel = new THREE.BoxGeometry(4.2, 0.12, 2.4).rotateX(0.3)
      kit.add(mat.solar, panel, x - w / 2 + 8 + c * 4.6, top + 1, z + d / 2 - 4 - r * 4)
    }
  }

  // Entrance on the side facing the path: steps, glass doors and a canopy on columns.
  const side = Math.abs(door.x - x) / w > Math.abs(door.z - z) / d ? 'x' : 'z'
  const out = side === 'x' ? Math.sign(door.x - x) : Math.sign(door.z - z)
  const at = (along: number, away: number): [number, number] => side === 'x'
    ? [x + out * (w / 2 + away), door.z + along]
    : [door.x + along, z + out * (d / 2 + away)]
  const piece = (m: THREE.Material, wide: number, high: number, deep: number, along: number, y: number, away: number) => {
    const [px, pz] = at(along, away)
    kit.add(m, tiledBox(side === 'x' ? deep : wide, high, side === 'x' ? wide : deep, 6), px, y, pz)
  }
  const grand = id === 'hall' || id === 'library'
  const wide = grand ? 18 : 9
  piece(mat.dark, wide * 0.55, 3, 0.5, 0, 2, 0.1)
  piece(mat.concrete, wide + 2, 0.3, 4.4, 0, 0.15, 2.2)
  piece(mat.trim, wide + 1, 0.5, 4, 0, grand ? 6.4 : 4.1, 2)
  const posts = grand ? 6 : 2
  for (let i = 0; i < posts; i++) {
    const [px, pz] = at(-wide / 2 + (i * wide) / (posts - 1), 3.5)
    const high = grand ? 6.2 : 3.9
    kit.add(mat.trim, new THREE.CylinderGeometry(0.4, 0.48, high, 12), px, high / 2, pz)
  }
  // Low hedges along the front, clear of the entrance.
  const front = side === 'x' ? d : w
  const middle = side === 'x' ? door.z - z : door.x - x
  for (const s of [-1, 1]) {
    const from = middle + s * (wide / 2 + 2)
    const len = s * (front / 2) * 1 - from
    if (Math.abs(len) < 3) continue
    const c = from + len / 2 - middle
    piece(mat.hedge, Math.abs(len), 1 + rng.next() * 0.3, 1.2, c, 0.55, 1.9)
  }
}

function gate(kit: Kit, mat: Mats) {
  const z = 306
  for (const s of [-1, 1]) {
    kit.add(mat.wall.brick, tiledBox(3, 8, 3, 20, 17.6), 210 + s * 10.5, 4, z)
    kit.add(mat.trim, tiledBox(3.8, 0.5, 3.8, 8), 210 + s * 10.5, 8.2, z)
  }
  kit.add(mat.trim, tiledBox(25, 1.6, 1.8, 8), 210, 9.2, z)
  kit.add(mat.tiles, tiledBox(27, 0.5, 3.6, 8), 210, 10.2, z)
  kit.add(mat.trim, tiledBox(5, 3, 4, 8), 226, 1.5, 300)
  kit.add(mat.tiles, tiledBox(6.4, 0.4, 5.4, 8), 226, 3.2, 300)
}

function buildPaths(scene: THREE.Object3D, kit: Kit, mat: Mats) {
  const closures = new Map<ClosureId, THREE.Object3D>()
  const barrier = new THREE.MeshStandardMaterial({
    roughness: 0.6,
    map: canvas(64, (g, s) => { g.fillStyle = '#f4f1ea'; g.fillRect(0, 0, s, s); g.fillStyle = '#c92a35'; for (let i = -1; i < 2; i++) { g.beginPath(); g.moveTo(i * s, s); g.lineTo(i * s + s / 2, s); g.lineTo(i * s + s * 1.5, 0); g.lineTo(i * s + s, 0); g.fill() } }),
  })
  const rail = (a: Point, b: Point, offset: number) => {
    const len = Math.hypot(b.x - a.x, b.z - a.z)
    const nx = (-(b.z - a.z) / len) * offset
    const nz = ((b.x - a.x) / len) * offset
    const turn = -Math.atan2(b.z - a.z, b.x - a.x)
    for (const y of [0.7, 1.2]) kit.add(mat.steel, new THREE.BoxGeometry(len - 6, 0.12, 0.12), (a.x + b.x) / 2 + nx, y, (a.z + b.z) / 2 + nz, turn)
    for (let t = 3; t <= len - 3; t += 5) kit.add(mat.steel, new THREE.BoxGeometry(0.14, 1.2, 0.14), a.x + ((b.x - a.x) * t) / len + nx, 0.6, a.z + ((b.z - a.z) * t) / len + nz)
  }
  EDGES.forEach((e, i) => {
    const a = NODES[e.a]
    const b = NODES[e.b]
    const ramp = e.closure === 'ramp'
    // Each path sits a hair higher than the last, so crossings don't flicker.
    const kerb = ribbon(a, b, 7.6, 0.2)
    kit.add(mat.concrete, kerb.geo, kerb.x, 0.04 + i * 0.003, kerb.z, kerb.turn)
    const top = ribbon(a, b, 6.6, 0.2)
    kit.add(ramp || e.stairs ? mat.concrete : mat.paving, top.geo, top.x, 0.14 + i * 0.006, top.z, top.turn)
    if (e.stairs) {
      const len = Math.hypot(b.x - a.x, b.z - a.z)
      for (let s = 6; s < len - 5; s += 3) {
        const t = s / len
        kit.add(mat.trim, tiledBox(6.4, 0.36, 1.4, 6), a.x + (b.x - a.x) * t, 0.42, a.z + (b.z - a.z) * t)
        kit.add(mat.dark, new THREE.BoxGeometry(6.4, 0.1, 0.18), a.x + (b.x - a.x) * t, 0.58, a.z + (b.z - a.z) * t + 0.62)
      }
    }
    if (e.stairs || ramp) for (const s of [-1, 1]) rail(a, b, s * 3.6)
    if (e.closure) {
      const group = closures.get(e.closure) ?? new THREE.Group()
      const len = Math.hypot(b.x - a.x, b.z - a.z)
      for (const t of [8 / len, 0.5, 1 - 8 / len]) {
        const bar = new THREE.Mesh(tiledBox(0.5, 1.6, 7, 3), barrier)
        bar.position.set(a.x + (b.x - a.x) * t, 1.5, a.z + (b.z - a.z) * t)
        bar.rotation.y = -Math.atan2(b.z - a.z, b.x - a.x)
        bar.castShadow = true
        group.add(bar)
      }
      group.visible = false
      closures.set(e.closure, group)
      scene.add(group)
    }
  })
  // Round paved plaza where the main paths cross.
  kit.add(mat.paving, new THREE.CylinderGeometry(9, 9, 0.2, 40), 210, 0.32, 200)
  kit.add(mat.paving, new THREE.CylinderGeometry(7, 7, 0.2, 32), 210, 0.31, 255)
  return closures
}

function furniture(kit: Kit, mat: Mats, glow: THREE.Material) {
  for (const e of EDGES) {
    const a = NODES[e.a]
    const b = NODES[e.b]
    const len = Math.hypot(b.x - a.x, b.z - a.z)
    if (len < 45 || e.stairs || e.closure === 'ramp') continue
    const dx = (b.x - a.x) / len
    const dz = (b.z - a.z) / len
    for (let t = 16, k = 0; t < len - 12; t += 22, k++) {
      const s = k % 2 ? 1 : -1
      const x = a.x + dx * t
      const z = a.z + dz * t
      kit.add(mat.dark, new THREE.CylinderGeometry(0.12, 0.18, 5.4, 8), x - dz * 4.6 * s, 2.7, z + dx * 4.6 * s)
      kit.add(glow, new THREE.SphereGeometry(0.45, 10, 8), x - dz * 4.6 * s, 5.6, z + dx * 4.6 * s)
      const bx = x + dx * 8 + dz * 5.2 * s
      const bz = z + dz * 8 - dx * 5.2 * s
      const turn = -Math.atan2(dz, dx)
      kit.add(mat.wood, new THREE.BoxGeometry(2.8, 0.16, 0.8), bx, 0.65, bz, turn)
      kit.add(mat.dark, new THREE.BoxGeometry(2.4, 0.6, 0.5), bx, 0.3, bz, turn)
    }
  }
}

// ---------- sports and food ----------

/** Turf mown in alternating bands. One texture repeat is 15 metres. */
function stripes(rng: Rng) {
  return new THREE.MeshStandardMaterial({ roughness: 1, map: canvas(512, (g, s) => {
    for (const i of [0, 1]) { g.fillStyle = i ? '#5f9440' : '#50843a'; g.fillRect((i * s) / 2, 0, s / 2, s) }
    speckle(g, s, rng, 14000, ['#3b6a2a44', '#83b35a33', '#4c7d3544'], 3)
  }) })
}

/** See-through netting, drawn as thin white lines. */
function netting() {
  const map = canvas(64, (g, s) => { g.strokeStyle = '#ffffff'; g.lineWidth = 7; g.strokeRect(0, 0, s, s) })
  return new THREE.MeshStandardMaterial({ map, transparent: true, opacity: 0.6, alphaTest: 0.2, side: THREE.DoubleSide, roughness: 1 })
}

function sheet(w: number, h: number, tile = 0.8) {
  const geo = new THREE.PlaneGeometry(w, h)
  const uv = geo.attributes.uv
  for (let i = 0; i < uv.count; i++) uv.setXY(i, (uv.getX(i) * w) / tile, (uv.getY(i) * h) / tile)
  return geo
}

/** Painted lines: an outline, given by its centre and size. */
function outline(kit: Kit, mat: Mats, x: number, y: number, z: number, w: number, d: number, thick: number) {
  for (const s of [-1, 1]) {
    kit.add(mat.line, new THREE.BoxGeometry(w + thick, 0.04, thick), x, y, z + (s * d) / 2)
    kit.add(mat.line, new THREE.BoxGeometry(thick, 0.04, d), x + (s * w) / 2, y, z)
  }
}

function footballGround(kit: Kit, mat: Mats) {
  const { x, z, w, d } = PITCH
  const y = 0.26
  kit.add(mat.turf, tiledBox(w + 7.5, 0.2, d + 7.5, 15), x, 0.12, z)
  outline(kit, mat, x, y, z, w, d, 0.4)
  kit.add(mat.line, new THREE.BoxGeometry(0.4, 0.04, d), x, y, z)
  kit.add(mat.line, new THREE.RingGeometry(8.6, 9, 48).rotateX(-Math.PI / 2), x, y + 0.03, z)
  kit.add(mat.line, new THREE.CircleGeometry(0.6, 16).rotateX(-Math.PI / 2), x, y + 0.03, z)
  for (const s of [-1, 1]) {
    const end = x + (s * w) / 2
    outline(kit, mat, end - s * 7, y, z, 14, 34, 0.4)
    outline(kit, mat, end - s * 2.75, y, z, 5.5, 17, 0.4)
    // Goal: two posts, a bar, and a net behind.
    for (const p of [-1, 1]) {
      kit.add(mat.line, new THREE.CylinderGeometry(0.2, 0.2, 3.6, 10), end, 1.9, z + p * 5)
      kit.add(mat.net, sheet(2.8, 3.6), end + s * 1.4, 1.9, z + p * 5)
    }
    kit.add(mat.line, new THREE.BoxGeometry(0.36, 0.36, 10.4), end, 3.7, z)
    kit.add(mat.net, sheet(10, 3.6), end + s * 2.8, 1.9, z, Math.PI / 2)
    kit.add(mat.net, sheet(2.8, 10).rotateX(-Math.PI / 2), end + s * 1.4, 3.65, z)
  }
  // Covered stand on the far side, facing the pitch.
  const back = z - d / 2 - 6
  for (let i = 0; i < 4; i++) {
    kit.add(mat.concrete, tiledBox(56, 0.9 * (i + 1), 2, 8), x, 0.45 * (i + 1), back - i * 2)
    kit.add(mat.surround, new THREE.BoxGeometry(55, 0.14, 0.9), x, 0.9 * (i + 1) + 0.12, back - i * 2 + 0.2)
  }
  for (let i = 0; i <= 6; i++) kit.add(mat.steel, new THREE.CylinderGeometry(0.16, 0.16, 8.4, 8), x - 27 + i * 9, 4.2, back - 7.2)
  kit.add(mat.trim, tiledBox(58, 0.3, 9, 8).rotateX(-0.1), x, 8.5, back - 3.4)
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) floodlight(kit, mat, x + sx * (w / 2 + 3), z + sz * (d / 2 + 2.6), 19, -sz)
}

function floodlight(kit: Kit, mat: Mats, x: number, z: number, high: number, towards: number) {
  kit.add(mat.steel, new THREE.CylinderGeometry(0.2, 0.36, high, 8), x, high / 2, z)
  kit.add(mat.dark, new THREE.BoxGeometry(4.6, 2.4, 0.4), x, high, z)
  for (let i = 0; i < 6; i++) kit.add(mat.line, new THREE.BoxGeometry(1.1, 0.8, 0.2), x - 1.5 + (i % 3) * 1.5, high - 0.5 + Math.floor(i / 3), z + towards * 0.25)
}

function badmintonCourts(kit: Kit, mat: Mats) {
  const { x, z, w, d } = COURTS
  kit.add(mat.surround, new THREE.BoxGeometry(w, 0.2, d), x, 0.14, z)
  const y = 0.32
  for (let c = 0; c < COURT.count; c++) {
    const cx = courtX(c)
    kit.add(mat.court, new THREE.BoxGeometry(COURT.w + 1, 0.06, COURT.d + 1), cx, 0.26, z)
    outline(kit, mat, cx, y, z, COURT.w, COURT.d, 0.22)
    outline(kit, mat, cx, y, z, COURT.w * 0.85, COURT.d, 0.22)
    for (const s of [-1, 1]) {
      kit.add(mat.line, new THREE.BoxGeometry(COURT.w, 0.04, 0.22), cx, y, z + s * 3)
      kit.add(mat.line, new THREE.BoxGeometry(COURT.w, 0.04, 0.22), cx, y, z + s * (COURT.d / 2 - 1.1))
      kit.add(mat.line, new THREE.BoxGeometry(0.22, 0.04, COURT.d / 2 - 3), cx, y, z + s * (COURT.d / 4 + 1.5))
      kit.add(mat.steel, new THREE.CylinderGeometry(0.12, 0.12, COURT.net, 8), cx + s * (COURT.w / 2 + 0.2), COURT.net / 2 + 0.2, z)
    }
    kit.add(mat.net, sheet(COURT.w + 0.4, 1.3, 0.6), cx, COURT.net - 0.5, z)
    kit.add(mat.line, new THREE.BoxGeometry(COURT.w + 0.4, 0.16, 0.1), cx, COURT.net + 0.16, z)
  }
  // Tall fence on three sides, open towards the path.
  const post = (px: number, pz: number) => kit.add(mat.steel, new THREE.CylinderGeometry(0.1, 0.1, 5, 6), px, 2.5, pz)
  for (let i = 0; i <= 9; i++) post(x - w / 2 + (i * w) / 9, z - d / 2)
  for (const s of [-1, 1]) {
    for (let i = 1; i <= 4; i++) post(x + (s * w) / 2, z - d / 2 + (i * d) / 4)
    kit.add(mat.net, sheet(d, 4.6, 1.6), x + (s * w) / 2, 2.6, z, Math.PI / 2)
    floodlight(kit, mat, x + s * (w / 2 + 1.5), z - d / 2 - 1, 13, 1)
  }
  kit.add(mat.net, sheet(w, 4.6, 1.6), x, 2.6, z - d / 2)
}

/** The terrace: a serving counter under a striped awning, a sign, and tables under umbrellas. */
function cafeteria(kit: Kit, mat: Mats) {
  const { x, z, d } = placeById.canteen.box!
  const front = z + d / 2
  kit.add(mat.paving, tiledBox(60, 0.2, 36, 8), x, 0.12, 233)
  kit.add(mat.dark, new THREE.BoxGeometry(26, 2.2, 0.4), x, 2.6, front + 0.5)
  kit.add(mat.wood, new THREE.BoxGeometry(27, 1.5, 1.2), x, 0.95, front + 0.9)
  kit.add(mat.trim, new THREE.BoxGeometry(27.6, 0.16, 1.7), x, 1.78, front + 0.9)
  const cloth = new THREE.MeshStandardMaterial({ roughness: 0.9, side: THREE.DoubleSide, map: canvas(64, (g, s) => { g.fillStyle = '#f6f0e2'; g.fillRect(0, 0, s, s); g.fillStyle = '#2f6b52'; g.fillRect(0, 0, s / 2, s) }) })
  kit.add(cloth, tiledBox(28, 0.12, 3.2, 2).rotateX(0.32), x, 4.1, front + 1.7)
  const sign = new THREE.MeshStandardMaterial({ roughness: 0.7, map: canvas(1024, (g, s) => {
    g.fillStyle = '#17243b'
    g.fillRect(0, 0, s, s)
    g.fillStyle = '#ffffff'
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    g.setTransform(1, 0, 0, 7, s / 2, s / 2) // the board is seven times wider than it is tall
    g.font = '700 118px Arial, sans-serif'
    g.fillText('CAFETERIA', 0, 4)
  }) })
  kit.add(mat.dark, new THREE.BoxGeometry(21.5, 3.3, 0.3), x, 7, front + 2.3)
  kit.add(sign, new THREE.PlaneGeometry(21, 3), x, 7, front + 2.5)
  for (const s of [-1, 1]) kit.add(mat.steel, new THREE.CylinderGeometry(0.14, 0.14, 7, 8), x + s * 10.4, 3.5, front + 2.2)
  const shades = [mat.umbrella, mat.tiles, mat.surround]
  TABLES.forEach((t, i) => {
    kit.add(mat.wood, new THREE.CylinderGeometry(1.25, 1.25, 0.14, 20), t.x, 1.7, t.z)
    kit.add(mat.steel, new THREE.CylinderGeometry(0.09, 0.09, 5, 6), t.x, 2.5, t.z)
    kit.add(shades[i % 3], new THREE.ConeGeometry(2.7, 1.1, 8), t.x, 5.1, t.z)
  })
}

/** Plants the Blender-made trees. `far` is how many to scatter outside the walls. */
export function plantTrees(scene: THREE.Object3D, parts: Parts, far: number) {
  const rng = makeRng(11)
  const nearPath = (p: Point) => EDGES.some((e) => {
    const a = NODES[e.a]
    const b = NODES[e.b]
    const l = (b.x - a.x) ** 2 + (b.z - a.z) ** 2
    const t = Math.max(0, Math.min(1, ((p.x - a.x) * (b.x - a.x) + (p.z - a.z) * (b.z - a.z)) / l))
    return Math.hypot(p.x - a.x - t * (b.x - a.x), p.z - a.z - t * (b.z - a.z)) < 9
  })
  const nearBuilding = (p: Point) => PLACES.some(({ box }) => box && Math.abs(p.x - box.x) < box.w / 2 + 7 && Math.abs(p.z - box.z) < box.d / 2 + 7)
  const onGround = (p: Point) => PLACES.some(({ ground: g }) => g && Math.abs(p.x - g.x) < g.w / 2 + 11 && p.z - g.z < g.d / 2 + 9 && g.z - p.z < g.d / 2 + 19)
  const spaced = (list: Point[], p: Point, gap: number) => list.every((s) => Math.hypot(s.x - p.x, s.z - p.z) > gap)
  const inside: Point[] = []
  for (let i = 0; i < 4000 && inside.length < 215; i++) {
    const p = { x: rng.int(20, 404), z: rng.int(BOUNDS.top + 6, 300) }
    if (!nearPath(p) && !nearBuilding(p) && !onGround(p) && spaced(inside, p, 7.5) && Math.hypot(p.x - 250, p.z - 228) > 34 && !(p.x > 218 && p.x < 234 && p.z > 292)) inside.push(p)
  }
  const outside: Point[] = []
  for (let i = 0; i < 4000 && outside.length < far; i++) {
    const p = { x: rng.int(-420, 850), z: rng.int(-420, 620) }
    const clear = p.x > BOUNDS.left - 8 && p.x < BOUNDS.right + 8 && p.z > BOUNDS.top - 8 && p.z < BOUNDS.bottom + 28
    if (!clear && Math.abs(p.z - 322) > 14 && spaced(outside, p, 10)) outside.push(p)
  }

  const GREENS = [0x9dc46a, 0x86b45a, 0xb2cc78, 0x7ba654, 0xc4cf85]
  const m = new THREE.Matrix4()
  const turn = new THREE.Quaternion()
  const up = new THREE.Vector3(0, 1, 0)
  const species = ['tree_a', 'tree_b', 'tree_b', 'tree_c']
  const plant = (spots: Point[], shadows: boolean) => {
    const kinds = spots.map((p) => ({ p, kind: rng.pick(species), size: 0.85 + rng.next() * 0.5, angle: rng.next() * 6.3 }))
    for (const kind of new Set(species)) {
      const mine = kinds.filter((t) => t.kind === kind)
      for (const part of ['wood', 'leaves']) {
        const { geometry, material } = parts[`${kind}_${part}`]
        const mesh = new THREE.InstancedMesh(geometry, material, mine.length)
        mine.forEach(({ p, size, angle }, i) => {
          mesh.setMatrixAt(i, m.compose(new THREE.Vector3(p.x, 0, p.z), turn.setFromAxisAngle(up, angle), new THREE.Vector3(size, size, size)))
          if (part === 'leaves') mesh.setColorAt(i, new THREE.Color(rng.pick(GREENS)))
        })
        mesh.castShadow = shadows
        mesh.receiveShadow = true
        scene.add(mesh)
      }
    }
  }
  plant(inside, true)
  plant(outside, false)
}
