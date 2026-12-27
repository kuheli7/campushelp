import * as THREE from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { PLACES, placeById, type ClosureId, type PlaceId, type Point } from '../engine/campus'
import { ME, VOLUNTEER } from '../engine/people'
import { buildCampus, loadParts, plantTrees, ribbon, roofHeight } from './campusModel'
import { Crowd, type Look } from './crowd'
import { Daylight } from './daylight'
import { Play } from './play'
import { SEARCH_MS, store } from './store'

const ASKER = 0xe0404c
const HELPER = 0xffc629
const INK = 0x17243b
const GROUND = 0.4 // top of the paving
const CENTRE = new THREE.Vector3(212, 0, 138)
const calm = window.matchMedia('(prefers-reduced-motion: reduce)')

type Label = { el: HTMLElement; at: () => THREE.Vector3 | null; place?: PlaceId; width: number; shown: string; order: number }
type Shot = { target: THREE.Vector3; offset: THREE.Vector3 }

/** The 3D campus. One scene serves both views: the flat map is the same campus seen from above. */
export class CampusScene {
  private host: HTMLElement
  private renderer: THREE.WebGLRenderer
  private scene = new THREE.Scene()
  private camera = new THREE.PerspectiveCamera(32, 1, 4, 4000)
  private controls: OrbitControls
  private crowd: Crowd | null = null // set once the models have loaded
  private play: Play
  private daylight: Daylight
  private closures: Map<ClosureId, THREE.Object3D>
  private routes = new THREE.Group()
  private routeKey = ''
  private routeMaterials = { helper: new THREE.MeshBasicMaterial({ color: HELPER, toneMapped: false }), ink: new THREE.MeshBasicMaterial({ color: INK, toneMapped: false }) }
  private pings: THREE.InstancedMesh
  private labels: Label[] = []
  private helperLabel: Label
  private askerLabel: Label
  private offset = new THREE.Vector3()
  private shotKey = ''
  private haze = new THREE.Fog(0xc3d3df, 1000, 2600)
  private free = false // true once the person has moved the camera themselves
  private seenVersion = -1
  private dirty = true
  private size = { w: 1, h: 1 }
  private shift = { left: 0, up: 0 } // eases towards store.inset
  private shifted = false // the picture has been slid for this window size
  private last = 0
  private slow = 0.016
  private frames = 0
  private raf = 0
  private disposed = false
  private observer: ResizeObserver

  constructor(host: HTMLElement) {
    this.host = host
    const phone = window.matchMedia('(pointer: coarse)').matches
    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' })
    this.renderer.setPixelRatio(Math.min(phone ? 1.25 : 1.5, window.devicePixelRatio))
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping
    this.renderer.toneMappingExposure = 0.85
    this.renderer.shadowMap.enabled = true
    this.renderer.shadowMap.autoUpdate = false // buildings and trees don't move, so their shadows are drawn once
    this.renderer.domElement.setAttribute('aria-hidden', 'true')
    host.append(this.renderer.domElement)

    this.controls = new OrbitControls(this.camera, this.renderer.domElement)
    this.controls.enableDamping = true
    this.controls.dampingFactor = 0.12
    this.controls.zoomToCursor = true
    this.controls.maxPolarAngle = 1.45
    this.controls.minDistance = 30
    this.controls.maxDistance = 2000
    this.controls.addEventListener('start', () => { this.free = true; store.setFree(true) })
    this.controls.addEventListener('change', () => { this.dirty = true })

    this.scene.fog = this.haze
    this.scene.add(this.routes)
    const campus = buildCampus(this.scene)
    this.closures = campus.closures
    this.daylight = new Daylight(this.scene, this.renderer, CENTRE, this.haze, campus.lamps, phone)

    this.play = new Play(this.scene)

    const dot = new THREE.MeshBasicMaterial({ color: HELPER, toneMapped: false, depthTest: false, transparent: true })
    this.pings = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 12, 8), dot, 220)
    this.pings.frustumCulled = false
    this.pings.renderOrder = 5
    this.pings.count = 0
    this.scene.add(this.pings)

    loadParts().then((parts) => {
      if (this.disposed) return
      plantTrees(this.scene, parts, phone ? 40 : 130)
      this.crowd = new Crowd(this.scene, parts, store.world.people.map((p) => p.gender === 'woman' || (p.gender === 'nonbinary' && p.id % 2 === 0)))
      this.renderer.shadowMap.needsUpdate = true
      this.frames = 0
      this.dirty = true
    }).catch((e) => console.error('Could not load the trees and students', e))

    this.helperLabel = this.addLabel('', 'map-person map-helper', () => {
      const id = this.cast().helper
      return id === undefined ? null : this.above(id, 7)
    }, 0)
    this.askerLabel = this.addLabel('', 'map-person map-me', () => {
      const id = this.cast().asker
      return id === undefined ? null : this.above(id, 7)
    }, 1)
    for (const p of PLACES) {
      const top = p.box ? new THREE.Vector3(p.box.x, roofHeight(p.id, p.box.floors) + 1, p.box.z) : p.ground ? new THREE.Vector3(p.ground.x, 11, p.ground.z - p.ground.d / 2) : new THREE.Vector3(p.door.x, 13, 306)
      this.addLabel(p.name, 'map-place', () => top, 3).place = p.id
    }
    for (const { el, place } of this.labels) if (place) el.addEventListener('click', () => store.visit(place))

    this.observer = new ResizeObserver(() => this.resize())
    this.observer.observe(host)
    this.resize()
    this.raf = requestAnimationFrame(this.loop)
  }

  dispose() {
    this.disposed = true
    cancelAnimationFrame(this.raf)
    this.observer.disconnect()
    this.controls.dispose()
    this.renderer.dispose()
    this.host.replaceChildren()
  }

  // ---------- people ----------

  /** The two people the app is about right now. One of them is "You". */
  private cast(): { helper?: number; asker?: number } {
    const r = store.focused()
    const live = r && r.status !== 'done' && !store.searching() ? r : undefined
    if (store.helping()) return { helper: VOLUNTEER, asker: live?.requesterId }
    if (store.watchId !== null && live) return { helper: live.match?.helperId, asker: live.requesterId }
    return { helper: live?.match?.helperId, asker: ME }
  }

  private nameLabels() {
    const { helper, asker } = this.cast()
    const name = (id?: number) => (id === undefined ? '' : store.world.people[id].name.split(' ')[0])
    const set = (l: Label, text: string) => { if (l.el.textContent !== text) { l.el.textContent = text; l.width = 0; this.dirty = true } }
    set(this.helperLabel, store.helping() ? 'You' : name(helper))
    set(this.askerLabel, asker === ME && !store.helping() ? 'You' : name(asker))
  }

  /** Walkers keep to the left of the path. People with free time stand on the grass in twos and threes. */
  private look(id: number, important: boolean): Omit<Look, 'scale' | 'role'> | null {
    const w = store.world
    const pos = important ? w.positionOf(id, w.now) : w.drawnPosition(id, w.now)
    if (!pos) return null
    const place = PLACES.find((p) => p.door.x === pos.x && p.door.z === pos.z)
    const area = place?.box ?? place?.ground
    if (place && !important) {
      const spot = this.play.spot(place.id, id)
      if (spot) return { id, ...spot }
    }
    if (!place || !area) {
      const ahead = important ? w.positionOf(id, w.now + 0.03) : w.drawnPosition(id, w.now + 0.03)
      const dx = (ahead?.x ?? pos.x) - pos.x
      const dz = (ahead?.z ?? pos.z) - pos.z
      const len = Math.hypot(dx, dz)
      if (!len) return { id, ...pos }
      const side = important ? (this.cast().asker === id ? 0.9 : -0.9) : 1 + (id % 3) * 0.75
      return { id, x: pos.x + (dz / len) * side, z: pos.z - (dx / len) * side }
    }
    const out = Math.atan2(place.door.z - area.z, place.door.x - area.x)
    const facing = (x: number, z: number, cx: number, cz: number) => Math.atan2(cx - x, cz - z)
    if (important) {
      const side = this.cast().asker === id ? 1.3 : -1.3
      const x = pos.x + Math.cos(out) * 7 - Math.sin(out) * side
      const z = pos.z + Math.sin(out) * 7 + Math.cos(out) * side
      return { id, x, z, turn: facing(x, z, x + Math.sin(out) * side, z - Math.cos(out) * side) }
    }
    if ((id * 7) % 10 < 5) return null // about half of them are inside
    const group = (id * 31) % 26
    const angle = out + (((group * 17) % 26) / 25 - 0.5) * 2.5
    const r = 9 + ((group * 11) % 26) * 0.62
    const cx = pos.x + Math.cos(angle) * r
    const cz = pos.z + Math.sin(angle) * r
    const seat = ((id % 5) / 5) * Math.PI * 2
    const x = cx + Math.cos(seat) * 1.5
    const z = cz + Math.sin(seat) * 1.5
    return { id, x, z, turn: facing(x, z, cx, cz) }
  }

  private drawPeople(time: number, dt: number) {
    if (!this.crowd) return
    const w = store.world
    const role = new Map<number, number>()
    for (const r of w.requests) {
      if (r.status !== 'open' && r.status !== 'matched' && r.status !== 'active') continue
      role.set(r.requesterId, ASKER)
      if (r.match && (r.status === 'active' || r.match.start - w.now < 12 || r.id === store.focusId)) role.set(r.match.helperId, HELPER)
    }
    const focus = store.focused()
    const { helper, asker } = this.cast()
    const main = new Set([helper, asker, focus && focus.status !== 'done' ? focus.requesterId : undefined])
    if (store.helping()) role.set(VOLUNTEER, HELPER)
    const here = new Map<PlaceId, number[]>()
    for (const p of w.people) {
      if (main.has(p.id)) continue
      const at = w.drawnPosition(p.id, w.now)
      const place = at && PLACES.find((q) => q.door.x === at.x && q.door.z === at.z)
      if (place) here.set(place.id, [...(here.get(place.id) ?? []), p.id])
    }
    this.play.update(here, store.playing || store.searching() ? dt : 0) // a paused day pauses the games too
    const looks: Look[] = []
    for (const p of w.people) {
      const l = this.look(p.id, main.has(p.id))
      // Students are drawn a little larger than life so they can be seen from above.
      if (l) looks.push({ ...l, role: role.get(p.id), scale: main.has(p.id) ? 2.5 : 1.8 })
    }
    this.crowd.update(looks, time, dt, GROUND, this.daylight.shadowAngle)
  }

  /** While searching, every volunteer lights up, then only the ones who could make it. */
  private drawPings(time: number) {
    const s = store.search
    this.pings.count = 0
    if (!s || !store.searching()) return
    const t = (performance.now() - s.at) / SEARCH_MS
    const m = new THREE.Matrix4()
    for (const id of t < 0.5 ? s.able : s.feasible) {
      const b = store.world.people[id].busy.find((x) => x.start <= store.world.now && store.world.now < x.end)
      if (b?.kind === 'arrive' || b?.kind === 'leave') continue
      const real = store.world.positionOf(id, store.world.now)
      if (!real) continue
      const playing = PLACES.some((p) => p.ground && p.door.x === real.x && p.door.z === real.z)
      const pos = (playing && this.crowd?.at(id)) || real
      const box = PLACES.find((p) => p.door.x === pos.x && p.door.z === pos.z)?.box
      const x = box ? box.x + (((id * 37) % 100) / 100 - 0.5) * box.w * 0.8 : pos.x
      const z = box ? box.z + (((id * 61) % 100) / 100 - 0.5) * box.d * 0.8 : pos.z
      const beat = (t < 0.5 ? 1.5 : 2.7) * (1 + 0.18 * Math.sin(time * 0.012 + id))
      this.pings.setMatrixAt(this.pings.count++, m.makeScale(beat, beat, beat).setPosition(x, box ? box.floors * 4.4 + 7 : 6, z))
    }
    this.pings.instanceMatrix.needsUpdate = true
  }

  private above(id: number, y: number) {
    const p = this.crowd?.at(id) ?? store.world.positionOf(id, store.world.now)
    return p ? new THREE.Vector3(p.x, y, p.z) : null
  }

  // ---------- route ----------

  /** The walks to show: ink for a route that isn't settled or that someone walks alone, yellow for the walk together. */
  private legs(): { path: Point[]; together: boolean }[] {
    const w = store.world
    const walk = (from: PlaceId, to: PlaceId, stepFree: boolean) => w.routes.get(from, to, stepFree)?.points ?? []
    const offer = store.helping() ? w.offer : null
    if (offer && !w.job()) {
      const { option: o, request: r } = offer
      return [{ path: walk(o.origin, o.place, false), together: false }, { path: walk(o.place, o.to, r.stepFree), together: true }]
    }
    const p = store.preview
    if (p) return [{ path: walk(p.from, p.to, p.stepFree), together: false }]
    const r = store.focused()
    const m = r?.match
    if (!r || !m || store.place || store.searching() || (r.status !== 'matched' && r.status !== 'active')) return []
    const shared = { path: w.people[m.helperId].busy.find((b) => b.jobId === r.id)?.path ?? [], together: true }
    return store.helping() && r.status === 'matched' ? [{ path: walk(m.origin, m.place, false), together: false }, shared] : [shared]
  }

  private drawRoute() {
    const legs = this.legs()
    const id = legs.map((l) => `${l.together}:${l.path.map((p) => `${p.x},${p.z}`).join(' ')}`).join('|')
    if (id === this.routeKey) return
    this.routeKey = id
    this.dirty = true
    for (const o of [...this.routes.children]) { (o as THREE.Mesh).geometry.dispose(); this.routes.remove(o) }
    for (const { path, together } of legs) path.slice(1).forEach((p, i) => {
      const piece = ribbon(path[i], p, together ? 2.4 : 1.1, 0.1)
      const mesh = new THREE.Mesh(piece.geo, together ? this.routeMaterials.helper : this.routeMaterials.ink)
      mesh.position.set(piece.x, together ? 0.55 : 0.6, piece.z)
      mesh.rotation.y = piece.turn
      this.routes.add(mesh)
    })
  }

  // ---------- camera ----------

  private overview(): Shot {
    const half = Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2))
    const { w, h } = this.size
    const { left, bottom, top } = store.inset
    const d = Math.max((((store.view === 'flat' ? 216 : w < 600 ? 148 : 178) / half) * h) / (h - bottom - top), (w < 600 ? 172 : 205) / (half * ((w - left) / h)))
    return { target: store.view === 'flat' ? new THREE.Vector3(212, 0, 118) : CENTRE.clone(), offset: store.view === 'flat' ? new THREE.Vector3(0, d, d * 0.02) : new THREE.Vector3(-d * 0.2, d * 0.52, d * 0.76) }
  }

  /** What the camera should look at: the walk itself, the route, or the whole campus. */
  private shot(): { key: string; shot: Shot } {
    const flat = store.view === 'flat'
    const r = store.focused()
    const whole = { key: `all-${store.view}`, shot: this.overview() }
    if (store.place) {
      const { box, ground, door } = placeById[store.place]
      const area = box ?? ground ?? { ...door, w: 40, d: 30 }
      const reach = Math.max(area.w, area.d * 1.3) + 32
      const far = reach / (2 * Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2)) * Math.min(1, (this.size.w - store.inset.left) / (this.size.h - store.inset.bottom)) * ((this.size.h - store.inset.bottom) / this.size.h))
      return { key: `place-${store.place}-${store.view}-${Object.values(store.inset).join()}`, shot: { target: new THREE.Vector3(area.x, box ? box.floors * 1.6 : 0, area.z), offset: flat ? new THREE.Vector3(0, far, far * 0.02) : new THREE.Vector3(-far * 0.3, far * 0.46, far * 0.84) } }
    }
    if (store.wide || store.searching()) return whole
    const live = r?.match && !store.preview && (r.status === 'active' || (r.status === 'matched' && r.match.start - store.world.now < (store.helping() ? 8 : 5)))
    if (r && live && !flat) {
      const p = this.above(store.helping() ? VOLUNTEER : r.requesterId, 0)
      if (p) return { key: `walk-${r.id}`, shot: { target: p, offset: new THREE.Vector3(-46, 52, 78) } }
    }
    const m = r?.status === 'done' ? undefined : r?.match
    const legs = this.legs().flatMap((l) => l.path)
    const path = legs.length ? legs : m ? [placeById[m.place].door] : null
    if (!path || flat) return whole
    const key = `route-${Object.values(store.inset).join()}-${path.map((q) => `${q.x},${q.z}`).join(' ')}`
    if (key !== this.framed?.key) this.framed = { key, shot: this.frame(path) }
    return this.framed
  }
  private framed: { key: string; shot: Shot } | null = null

  /** The closest view that keeps the whole route clear of the panel, the controls and the screen edges. */
  private frame(path: Point[]): Shot {
    const xs = path.map((p) => p.x)
    const zs = path.map((p) => p.z)
    const target = new THREE.Vector3((Math.min(...xs) + Math.max(...xs)) / 2, 0, (Math.min(...zs) + Math.max(...zs)) / 2)
    const { offset } = this.overview()
    const view = this.camera.clone()
    const { w, h } = this.size
    const { left, bottom, top } = store.inset
    view.setViewOffset(w, h, -left / 2, (bottom - top) / 2, w, h)
    const edges = { left: (2 * left) / w - 1 + 0.1, right: 0.88, top: 0.86 - (2 * top) / h, bottom: (2 * bottom) / h - 0.88 }
    for (let scale = 0.4; scale < 1; scale += 0.04) {
      const at = offset.clone().multiplyScalar(scale)
      view.position.copy(target).add(at)
      view.lookAt(target)
      view.updateMatrixWorld()
      const fits = path.every((p) => {
        const q = new THREE.Vector3(p.x, 0, p.z).project(view)
        return q.x > edges.left && q.x < edges.right && q.y > edges.bottom && q.y < edges.top
      })
      if (fits) return { target, offset: at }
    }
    return this.overview()
  }

  private moveCamera(dt: number, jump = false) {
    const { key: name, shot } = this.shot()
    const key = `${name}#${store.recentres}`
    if (key !== this.shotKey) { this.shotKey = key; this.free = false; store.setFree(false) }
    if (this.free) return
    const k = jump || calm.matches ? 1 : 1 - Math.exp(-dt * 2.6)
    this.offset.copy(this.camera.position).sub(this.controls.target)
    if (!jump && this.controls.target.distanceTo(shot.target) < 0.02 && this.offset.distanceTo(shot.offset) < 0.05) return
    this.controls.target.lerp(shot.target, k)
    this.offset.lerp(shot.offset, k)
    this.camera.position.copy(this.controls.target).add(this.offset)
    this.dirty = true
  }

  /** Slide the picture so the campus stays centred in the part of the map that isn't covered. */
  private shiftView(k: number) {
    const { left, bottom, top } = store.inset
    const up = (bottom - top) / 2
    const { w, h } = this.size
    if (this.shifted && Math.abs(left - this.shift.left) < 0.5 && Math.abs(up - this.shift.up) < 0.5) return
    this.shift.left += (left - this.shift.left) * k
    this.shift.up += (up - this.shift.up) * k
    this.camera.setViewOffset(w, h, -this.shift.left / 2, this.shift.up, w, h)
    this.shifted = true
    this.dirty = true
  }

  private resize() {
    const { clientWidth: w, clientHeight: h } = this.host
    if (!w || !h) return
    this.size = { w, h }
    this.shifted = false
    this.renderer.setSize(w, h)
    this.camera.aspect = w / h
    this.shiftView(1)
    this.free = false
    this.framed = null
    this.dirty = true
    this.moveCamera(0, true)
  }

  // ---------- labels ----------

  private addLabel(text: string, className: string, at: () => THREE.Vector3 | null, order: number): Label {
    const el = document.createElement('div')
    el.className = `map-label ${className}`
    el.textContent = text
    this.host.append(el)
    const label: Label = { el, at, width: 0, shown: '', order }
    this.labels.push(label)
    this.labels.sort((a, b) => a.order - b.order)
    return label
  }

  /** People first, then the two ends of the route, then other places, skipping any that would overlap. */
  private placeLabels() {
    const { w, h } = this.size
    const r = store.focused()
    const offer = store.helping() ? store.world.offer?.option : undefined
    const ends = new Set<PlaceId | undefined>(store.place ? [store.place] : store.preview ? [store.preview.from, store.preview.to] : offer ? [offer.place, offer.to] : r?.match && r.status !== 'done' ? [r.match.place, r.match.to] : [])
    const boxes: number[][] = []
    const ordered = [...this.labels].sort((a, b) => (a.order - Number(ends.has(a.place))) - (b.order - Number(ends.has(b.place))))
    for (const label of ordered) {
      const p = label.at()?.clone().project(this.camera)
      let state = 'off'
      if (p && p.z < 1) {
        if (!label.width) { label.el.hidden = false; label.width = label.el.offsetWidth }
        const x = Math.round(((p.x + 1) / 2) * w)
        let y = Math.round(((1 - p.y) / 2) * h)
        const box = () => [x - label.width / 2 - 3, y - 29, x + label.width / 2 + 3, y + 3]
        const hits = () => boxes.find((b) => box()[0] < b[2] && box()[2] > b[0] && box()[1] < b[3] && box()[3] > b[1])
        if (label.order < 2) for (let hit = hits(), n = 0; hit && n < 3; hit = hits(), n++) y = hit[1] - 3
        const cut = box()[0] < 0 || box()[2] > w || box()[1] < store.inset.top // half off screen, or under the top bar
        if (label.order < 2 || (!hits() && !cut)) { boxes.push(box()); state = `${x},${y},${ends.has(label.place)}` }
      }
      if (state === label.shown) continue
      label.shown = state
      label.el.hidden = state === 'off'
      if (state === 'off') continue
      const [x, y] = state.split(',')
      label.el.style.transform = `translate(${x}px, ${y}px) translate(-50%, -100%)`
      label.el.classList.toggle('is-end', ends.has(label.place) && !!label.place)
    }
  }

  // ---------- loop ----------

  /** On slower computers, draw fewer pixels rather than stutter. Battery savers cap pages at 30 frames a second, so only act well below that. */
  private keepSmooth(dt: number) {
    if (!this.crowd || this.frames++ < 40) return
    this.slow = this.slow * 0.95 + dt * 0.05
    const ratio = this.renderer.getPixelRatio()
    if (this.slow > 0.04 && ratio > 0.75) {
      this.renderer.setPixelRatio(Math.max(0.75, ratio * 0.8))
      this.slow = 0.016
      this.frames = 0
    }
  }

  private loop = (time: number) => {
    this.raf = requestAnimationFrame(this.loop)
    const dt = Math.min(0.1, (time - this.last) / 1000)
    this.last = time
    store.frame(dt)
    if (store.version !== this.seenVersion) { this.seenVersion = store.version; this.dirty = true }
    this.shiftView(calm.matches ? 1 : 1 - Math.exp(-dt * 6))
    this.moveCamera(dt)
    this.controls.update()
    // Nothing to redraw while paused and still.
    if (!store.running() && !store.searching() && !this.dirty && time - this.settledAt > 600) return
    if (this.dirty) this.settledAt = time
    this.dirty = false
    for (const [id, group] of this.closures) {
      const closed = store.world.routes.closed.has(id)
      if (group.visible !== closed) { group.visible = closed; this.renderer.shadowMap.needsUpdate = true }
    }
    if (this.daylight.update(store.world.now)) this.renderer.shadowMap.needsUpdate = true
    this.nameLabels()
    this.drawPeople(time, dt)
    this.drawPings(time)
    this.drawRoute()
    this.haze.near = Math.max(1000, this.controls.getDistance() + 350) // keeps the campus clear when a phone zooms far out
    this.haze.far = this.haze.near + 1600
    this.keepSmooth(dt)
    this.renderer.render(this.scene, this.camera)
    this.placeLabels()
  }
  private settledAt = 0
}
