import * as THREE from 'three'
import type { ClosureId, Point } from '../engine/campus'
import { buildCampus, loadParts, plantTrees, ribbon } from './campusModel'
import { Crowd } from './crowd'
import { Daylight } from './daylight'
import type { Pose } from './motion'
import { COURT, type Play } from './play'

const HELPER = 0xffc629
const INK = 0x17243b

export type Setup = { canvas: OffscreenCanvas | HTMLCanvasElement; phone: boolean; ratio: number; longHair: boolean[]; glb: ArrayBuffer | null }
export type Frame = Pick<Play, 'ball' | 'shuttles'> & {
  w: number; h: number; dt: number; minute: number; near: number
  camera: number[]; projection: number[]
  closed: ReadonlySet<ClosureId>
  poses: Pose[]
  pings: { x: number; y: number; z: number; beat: number }[]
  legs: { path: Point[]; together: boolean }[]
}

/** Only the renderer touches WebGL. It can also run locally on browsers without OffscreenCanvas. */
export class CampusRenderer {
  private renderer: THREE.WebGLRenderer
  private scene = new THREE.Scene()
  private camera = new THREE.PerspectiveCamera(32, 1, 4, 4000)
  private haze = new THREE.Fog(0xc3d3df, 1000, 2600)
  private daylight: Daylight
  private crowd?: Crowd
  private closures: Map<ClosureId, THREE.Object3D>
  private routes = new THREE.Group()
  private routeKey = ''
  private routeMaterials = { helper: new THREE.MeshBasicMaterial({ color: HELPER, toneMapped: false }), ink: new THREE.MeshBasicMaterial({ color: INK, toneMapped: false }) }
  private pings: THREE.InstancedMesh
  private ball: THREE.Mesh
  private shuttles: THREE.InstancedMesh
  private slow = 0.016
  private first = true
  private frames = 0
  private w = 0
  private h = 0

  constructor({ canvas, phone, ratio }: Setup) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' })
    this.renderer.setPixelRatio(Math.min(phone ? 1.25 : 1.5, ratio))
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping
    this.renderer.toneMappingExposure = 0.85
    this.renderer.shadowMap.enabled = true
    this.renderer.shadowMap.autoUpdate = false // buildings and trees don't move, so their shadows are drawn once

    this.scene.fog = this.haze
    this.scene.add(this.routes)
    const campus = buildCampus(this.scene)
    this.closures = campus.closures
    this.daylight = new Daylight(this.scene, this.renderer, new THREE.Vector3(212, 0, 138), this.haze, campus.lamps, phone)

    const white = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.6 })
    this.ball = new THREE.Mesh(new THREE.SphereGeometry(0.5, 14, 10), white)
    this.shuttles = new THREE.InstancedMesh(new THREE.ConeGeometry(0.28, 0.5, 8), white, COURT.count)
    this.shuttles.frustumCulled = false
    this.scene.add(this.ball, this.shuttles)

    const dot = new THREE.MeshBasicMaterial({ color: HELPER, toneMapped: false, depthTest: false, transparent: true })
    this.pings = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 12, 8), dot, 220)
    this.pings.frustumCulled = false
    this.pings.renderOrder = 5
    this.pings.count = 0
    this.scene.add(this.pings)
  }

  async load({ phone, longHair, glb }: Setup) {
    if (!glb) return
    try {
      const parts = await loadParts(glb)
      plantTrees(this.scene, parts, phone ? 40 : 130)
      this.crowd = new Crowd(this.scene, parts, longHair)
    } catch (error) {
      console.error('Could not load the trees and students', error)
    }
  }

  /** A submitted frame can still be seconds away from showing up on software WebGL. */
  private async firstFrame() {
    const gl = this.renderer.getContext() as WebGL2RenderingContext
    const fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0)
    if (!fence) return
    gl.flush()
    while (gl.clientWaitSync(fence, 0, 0) === gl.TIMEOUT_EXPIRED) {
      await new Promise((resolve) => setTimeout(resolve, 16))
    }
    gl.deleteSync(fence)
  }

  dispose() { this.renderer.dispose() }

  private drawRoute(legs: Frame['legs']) {
    const id = legs.map((l) => `${l.together}:${l.path.map((p) => `${p.x},${p.z}`).join(' ')}`).join('|')
    if (id === this.routeKey) return
    this.routeKey = id
    for (const o of [...this.routes.children]) { (o as THREE.Mesh).geometry.dispose(); this.routes.remove(o) }
    for (const { path, together } of legs) path.slice(1).forEach((p, i) => {
      const piece = ribbon(path[i], p, together ? 2.4 : 1.1, 0.1)
      const mesh = new THREE.Mesh(piece.geo, together ? this.routeMaterials.helper : this.routeMaterials.ink)
      mesh.position.set(piece.x, together ? 0.55 : 0.6, piece.z)
      mesh.rotation.y = piece.turn
      this.routes.add(mesh)
    })
  }

  /** On slower computers, draw fewer pixels rather than stutter. Battery savers cap pages at 30 frames a second, so only act well below that. */
  private keepSmooth(dt: number) {
    if (this.frames++ < 40) return
    this.slow = this.slow * 0.95 + dt * 0.05
    const ratio = this.renderer.getPixelRatio()
    if (this.slow > 0.04 && ratio > 0.75) {
      this.renderer.setPixelRatio(Math.max(0.75, ratio * 0.8))
      this.slow = 0.016
      this.frames = 0
    }
  }

  draw(frame: Frame, drawn: () => void) {
    const { w, h, minute, near, poses, ball, shuttles, pings } = frame
    if (this.w !== w || this.h !== h) {
      this.renderer.setSize(w, h, false)
      this.w = w
      this.h = h
    }
    this.camera.matrix.fromArray(frame.camera).decompose(this.camera.position, this.camera.quaternion, this.camera.scale)
    this.camera.projectionMatrix.fromArray(frame.projection)
    this.camera.projectionMatrixInverse.copy(this.camera.projectionMatrix).invert()
    this.haze.near = near
    this.haze.far = near + 1600
    for (const [id, group] of this.closures) {
      const closed = frame.closed.has(id)
      if (group.visible !== closed) { group.visible = closed; this.renderer.shadowMap.needsUpdate = true }
    }
    if (this.daylight.update(minute)) this.renderer.shadowMap.needsUpdate = true
    this.crowd?.update(poses, 0.4, this.daylight.shadowAngle)
    this.ball.visible = ball.visible
    this.ball.position.set(ball.x, ball.y, ball.z)
    const m = new THREE.Matrix4()
    this.shuttles.count = shuttles.length
    shuttles.forEach(({ x, y, z }, i) => this.shuttles.setMatrixAt(i, m.makeTranslation(x, y, z)))
    this.shuttles.instanceMatrix.needsUpdate = true
    this.pings.count = pings.length
    pings.forEach(({ x, y, z, beat }, i) => this.pings.setMatrixAt(i, m.makeScale(beat, beat, beat).setPosition(x, y, z)))
    this.pings.instanceMatrix.needsUpdate = true
    this.drawRoute(frame.legs)
    this.keepSmooth(frame.dt)
    this.renderer.render(this.scene, this.camera)
    if (this.first) {
      this.first = false
      this.firstFrame().then(drawn)
    } else drawn()
  }
}
