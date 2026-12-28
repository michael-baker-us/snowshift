import { boats, type Boat } from '../game/vehicles.ts'
import { dye } from '../game/paint.ts'
import { style } from '../shared/renderer.ts'
import * as T from 'three/webgpu'
import {
  attribute,
  cameraPosition,
  mix,
  normalWorld,
  normalize,
  positionWorld,
  positionLocal,
  smoothstep,
  texture,
  uv,
  vec3,
} from 'three/tsl'
import { modelMesh } from '../shared/models.ts'
import { landLayer } from './shelter.ts'
import { beacon, rangeLight } from './headlands.ts'
import type { Lights } from './lights.ts'
import type { Atmosphere } from './sky.ts'
import type { Cutter } from './navigation.ts'

export function channel(
  scene: T.Scene,
  ship: T.Mesh,
  chop: T.Texture,
  air: Atmosphere,
  lights: Lights,
  towers: T.Group | undefined,
  id: Boat,
) {
  const hull = boats[id]
  const paint = new T.MeshStandardNodeMaterial({ side: T.DoubleSide })
  const kind = uv().x
  const lamp = smoothstep(4.9, 5, kind).mul(smoothstep(5, 5.1, kind).oneMinus())
  const glass = smoothstep(3.9, 4, kind).mul(smoothstep(4, 4.1, kind).oneMinus())
  const pigment = attribute('color', 'vec3')
  // Preserve the port and starboard lenses when applying a team paint.
  const base = mix(dye(pigment), pigment, lamp.max(glass))
  const local = positionLocal
  const salt = texture(chop, local.xz.add(local.y.mul(0.26)).mul(0.118)).b
  const streaks = texture(chop, local.xz.mul(0.26).add(local.y.mul(0.02))).b
  const tint = vec3(base).mul(salt.mul(0.27).add(0.82)).mul(streaks.mul(0.35).add(0.75))
  paint.colorNode = tint
  paint.roughnessNode = mix(
    style === 'miniature' ? salt.mul(0.08).add(0.16) : salt.mul(0.31).add(0.29),
    0.12,
    glass,
  )
  paint.metalnessNode = glass.mul(0.38).add(0.18)
  const eye = normalize(cameraPosition.sub(positionWorld))
  const reflected = normalWorld.dot(eye).abs().oneMinus().pow(2)
  const reflectedRay = normalWorld.mul(normalWorld.dot(eye).mul(2)).sub(eye)
  const windowSky = air.reflectedSky(reflectedRay).mul(reflected.mul(0.55).add(0.08)).mul(glass)
  const cabin = smoothstep(5.18, 6.59, local.y)
  const pane = glass.mul(mix(0.19, 0.59, cabin)).mul(streaks.mul(0.25).add(0.85))
  const emission = tint.mul(lamp.mul(9).add(pane))
  paint.maskNode = lights.aboveWater
  paint.emissiveNode = emission.mul(lights.gain).add(windowSky)
  if (style === 'poly') {
    // Cream cabin, sea glass and a high visibility deck around the winch.
    const deck = smoothstep(1.95, 2.38, local.y).mul(smoothstep(2.55, 2.79, local.y).oneMinus())
    const rescue = mix(base, dye(vec3(1.0, 0.18, 0.018)), deck.mul(0.89))
    const enamel = mix(id === 'kestrel' ? rescue : base, vec3(0.038, 0.53, 0.64), glass)
    paint.colorNode = enamel
    paint.metalnessNode = lamp
    paint.roughnessNode = glass.mul(-0.36).add(0.74)
    paint.emissiveNode = emission.mul(lights.gain).add(enamel.mul(air.ambient.mul(0.38).add(0.43)))
  }
  ship.material = paint
  ship.castShadow = ship.receiveShadow = true
  scene.add(ship)
  if (towers)
    for (const [name, site, light] of [
      ['Beacon', beacon, lights.warm.mul(lights.strength)],
      ['RangeLight', rangeLight, lights.red.mul(lights.flash)],
    ] as const) {
      const tower = modelMesh(towers, name)
      const masonry = new T.MeshStandardNodeMaterial({ side: T.DoubleSide })
      const scuff = texture(chop, local.xz.mul(0.12).add(local.y.mul(0.011))).b
      const rust = smoothstep(0.56, 0.83, scuff).mul(streaks)
      const stained = tint.mul(mix(vec3(1), vec3(0.68, 0.41, 0.24), rust))
      masonry.colorNode = stained.mul(lamp.oneMinus())
      masonry.roughnessNode = mix(salt.mul(0.26).add(0.54), 0.17, glass)
      masonry.emissiveNode = light
        .mul(lamp)
        .mul(7)
        .add(lights.warm.mul(glass).mul(lights.gain).mul(1.21))
        .add(stained.mul(air.ambient.rgb).mul(0.23))
        .add(windowSky)
      tower.material = masonry
      tower.position.set(site.x, site.high, site.z)
      tower.layers.enable(landLayer)
      scene.add(tower)
    }
  const lens = new T.PointLight(0xffb15e, 12, 14)
  lens.position.set(0, 4.85 * hull.cabin, 4.6 * hull.length)
  ship.add(lens)
  let radar: T.Mesh | undefined
  if (id === 'kestrel') {
    radar = new T.Mesh(
      new T.BoxGeometry(2.5, 0.26, 0.36),
      new T.MeshStandardMaterial({ color: 0xebeee3 }),
    )
    radar.position.set(0, 7.81, -2.36)
    ship.add(radar)
    // Painted transom lettering.
    const plate = document.createElement('canvas')
    plate.width = 768
    plate.height = 144
    const ctx = plate.getContext('2d')!
    ctx.fillStyle = '#fff8ea'
    ctx.textAlign = 'center'
    ctx.font = '900 108px Arial'
    ctx.fillText('KESTREL', 384, 110)
    const label = new T.Mesh(
      new T.PlaneGeometry(2.63, 0.46),
      new T.MeshBasicMaterial({
        map: new T.CanvasTexture(plate),
        transparent: true,
        depthWrite: false,
      }),
    )
    label.position.set(1.34, 1.37, 9.972)
    label.scale.setScalar(0.65)
    label.rotation.x = -0.16
    ship.add(label)
  }
  function update(b: Cutter) {
    ship.position.set(b.x, b.y - 0.26 * hull.length, b.z)
    ship.rotation.set(b.pitch, -b.heading, b.roll, 'YXZ')
    if (radar) radar.rotation.y = b.time * 2.6
    lens.intensity = 12 * lights.gain.value
  }
  return { ship, update }
}
