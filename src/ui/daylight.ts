import * as THREE from 'three'
import { Sky } from 'three/addons/objects/Sky.js'

const SUNRISE = 6.25 * 60
const SUNSET = 18.6 * 60
const NOON = new THREE.Color(0xfff1da)
const LOW = new THREE.Color(0xffa04a)
const SKY = new THREE.Color(0xcfe3f5)
const DUSK = new THREE.Color(0xf3c49a)
const HAZE = new THREE.Color(0xc3d3df)
const DUSTY = new THREE.Color(0xe6c2a2)

/** The sun crosses the sky as the day goes on: cool long shadows in the morning, gold in the evening. */
export class Daylight {
  private sky = new Sky()
  private sun = new THREE.DirectionalLight(NOON, 3.6)
  private fill = new THREE.HemisphereLight(SKY, 0x6d7a4a, 0.75)
  private centre: THREE.Vector3
  private fog: THREE.Fog
  private lamps: THREE.MeshStandardMaterial
  private step = NaN
  /** Which way shadows fall on the ground, for the students' simple shadows. */
  shadowAngle = 0

  constructor(scene: THREE.Scene, renderer: THREE.WebGLRenderer, centre: THREE.Vector3, fog: THREE.Fog, lamps: THREE.MeshStandardMaterial, phone: boolean) {
    this.centre = centre
    this.fog = fog
    this.lamps = lamps
    const dress = (sky: Sky) => {
      sky.scale.setScalar(2800)
      sky.material.uniforms.rayleigh.value = 1.1
      sky.material.uniforms.mieCoefficient.value = 0.006
      sky.material.uniforms.mieDirectionalG.value = 0.8
      sky.material.uniforms.sunPosition.value.set(0.4, 0.75, 0.5)
      return sky
    }
    scene.add(dress(this.sky))
    // Windows reflect one mid-morning sky all day. Redrawing it as the sun moves would cost a visible pause.
    const skyOnly = new THREE.Scene()
    skyOnly.add(dress(new Sky()))
    const generator = new THREE.PMREMGenerator(renderer)
    scene.environment = generator.fromScene(skyOnly, 0, 1, 6000).texture
    scene.environmentIntensity = 0.1
    generator.dispose()

    this.sun.castShadow = true
    this.sun.shadow.mapSize.setScalar(phone ? 2048 : 4096)
    this.sun.shadow.normalBias = 0.6
    Object.assign(this.sun.shadow.camera, { left: -270, right: 270, top: 250, bottom: -250, near: 50, far: 1050 })
    this.sun.target.position.copy(centre)
    scene.add(this.sun, this.sun.target, this.fill)
  }

  /** Moves the sun in steps of five campus minutes. True when shadows have to be redrawn. */
  update(minute: number): boolean {
    const step = Math.floor(minute / 5)
    if (step === this.step) return false
    this.step = step
    const day = THREE.MathUtils.clamp((step * 5 - SUNRISE) / (SUNSET - SUNRISE), 0.03, 0.97)
    const across = Math.cos(day * Math.PI) // 1 in the east, -1 in the west
    const height = Math.sin(day * Math.PI)
    // Never quite on the horizon, or every shadow would cover the whole campus.
    const direction = new THREE.Vector3(across, Math.max(0.3, height * 1.05), 0.46).normalize()
    const low = THREE.MathUtils.smoothstep(1 - height, 0.35, 0.88) * (across < 0 ? 1 : 0.35)
    this.sun.position.copy(this.centre).addScaledVector(direction, 460)
    this.sun.color.copy(NOON).lerp(LOW, low)
    this.sun.intensity = 3.6 + low * 2.6
    this.fill.color.copy(SKY).lerp(DUSK, low)
    this.fill.intensity = 0.75 + low * 0.15
    this.fog.color.copy(HAZE).lerp(DUSTY, low)
    this.sky.material.uniforms.sunPosition.value.copy(direction)
    this.lamps.emissiveIntensity = 0.35 + low * 2.4
    this.shadowAngle = Math.atan2(direction.z, -direction.x)
    return true
  }
}
