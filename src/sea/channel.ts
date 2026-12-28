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
import { islands, shore } from './chart.ts'
import { random as rng } from '../shared/math.ts'
import { type Cutter } from './navigation.ts'

function cliffs(rock: T.Texture) {
  const pos: number[] = [],
    indices: number[] = [],
    color: number[] = []
  const rand = rng(9281)
  for (const p of islands) {
    const near = Math.hypot(p.x, p.z) < 310
    const n = near ? 146 : 68,
      m = near ? 34 : 18
    const start = pos.length / 3
    // Lift an irregular contour from the surveyed shoreline, then break
    // the upper walls into tilted beds, vertical fissures and scree.
    const low = p === islands[0]
    const tilt = 0.14 * Math.cos(p.seed)
    for (let j = 0; j <= m; j++) {
      const f = (j - 2) / (m - 2)
      for (let i = 0; i < n; i++) {
        const a = (i * Math.PI * 2) / n
        const t = a + p.seed
        const layers = f * 55 + 3.9 * Math.sin(t + f * 1.8) + Math.cos(5 * t)
        const bed = Math.sin(layers) + Math.cos(layers * 2.1) * 0.41
        const gully = Math.sin(a * 13 + p.seed + f * 2 + 0.62 * Math.sin(21 * a))
        const cracks = Math.pow(0.5 + 0.5 * Math.sin(t * 34 + gully * 1.5 + f * 3.1), 4)
        const crag = 0.14 * Math.cos(5 * t + f * 1.8) + 0.093 * gully + 0.045 * Math.cos(31 * t + f * 4)
        const rough = (rand() - 0.5) * 0.048
        const cut = Math.min(1, Math.abs(f) * 9)
        const slope = low ? 0.75 : 0.57 + 0.19 * Math.cos(p.seed)
        const u = 1 - f * slope - 0.11 * Math.sin(f * 3) - Math.max(0, f - 0.74) ** 2 * 8.3
        const r =
          shore(p, a) *
          Math.max(0, u + cut * (0.015 * bed + crag * 0.53 - 0.05 * cracks + rough)) *
          (j === m ? 0 : 1)
        const top = 1 + 0.23 * Math.sin(3 * t) + 0.076 * gully + 0.15 * Math.cos(7 * t) + crag * 0.49
        const h =
          j === 0
            ? -10
            : p.high * f * (1 + (top - 1) * Math.min(1, (1 - f) * 5) + tilt * Math.cos(t) + rough)
        const cap = j === m || (low && r < 5)
        pos.push(
          p.x + r * Math.cos(a) + (low ? 0 : p.radius * f * tilt),
          cap ? p.high : h,
          p.z + r * Math.sin(a),
        )
        const shade = 0.85 - 0.54 * cracks + 0.3 * gully + rand() * 0.24 + bed * 0.14
        color.push(shade, shade, shade)
        if (j > 0) {
          const k = start + j * n + i,
            next = start + j * n + ((i + 1) % n)
          indices.push(k - n, k, next, next, next - n, k - n)
        }
      }
    }
  }
  const geo = new T.BufferGeometry()
  geo.setIndex(indices)
  geo.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
  geo.setAttribute('color', new T.Float32BufferAttribute(color, 3))
  geo.computeVertexNormals()
  rock.wrapS = rock.wrapT = T.RepeatWrapping
  rock.colorSpace = T.SRGBColorSpace
  rock.anisotropy = 4
  const mat = new T.MeshStandardNodeMaterial({ side: T.DoubleSide, vertexColors: true })
  const p = positionWorld.mul(vec3(0.094, 0.134, 0.094))
  const weight = normalWorld.abs().pow(4)
  const rgb = texture(rock, p.xy)
    .rgb.mul(weight.z)
    .add(texture(rock, p.yz).rgb.mul(weight.x))
    .add(texture(rock, p.xz).rgb.mul(weight.y))
    .div(weight.x.add(weight.y).add(weight.z))
  const dry = smoothstep(0.27, 4.1, positionWorld.y.add(rgb.g.mul(2)))
  const moss = smoothstep(0.41, 0.88, normalWorld.y.add(rgb.r.mul(0.52))).mul(dry)
  mat.colorNode = rgb
    .mul(mix(vec3(0.74, 0.8, 0.87), vec3(0.58, 0.68, 0.32), moss))
    .mul(dry.mul(0.74).add(0.26))
  const grit = texture(rock, p.xy.mul(3).add(p.z)).r
  mat.colorNode = mat.colorNode.mul(grit.mul(2.02).add(0.39))
  mat.emissiveNode = mat.colorNode.mul(0.083)
  mat.roughnessNode = dry.mul(0.54).add(0.27)
  const rockFace = new T.Mesh(geo, mat)
  // Broken talus gives the surf a scale reference and interrupts the
  // junction of the near headlands and the waves.
  const boulders = new T.InstancedMesh(new T.DodecahedronGeometry(1, 0), mat, 700)
  const transform = new T.Object3D()
  let count = 0
  for (const p of islands) {
    if (Math.hypot(p.x, p.z) > 380) continue
    for (let j = 0; j < 44; j++) {
      const a = rand() * Math.PI * 2
      const radius = shore(p, a) - rand() * 1.35
      const size = Math.min(1, p.radius * 0.06) * (0.43 + rand() ** 2 * 2.05)
      transform.position.set(p.x + radius * Math.cos(a), size * 0.31, p.z + radius * Math.sin(a))
      transform.rotation.set(rand() - 0.5, a, rand() - 0.5)
      transform.scale.set(size * 0.84, size * (0.64 + rand() * 1.32), size * 1.38)
      transform.updateMatrix()
      boulders.setMatrixAt(count++, transform.matrix)
    }
  }
  boulders.count = count
  rockFace.add(boulders)
  return rockFace
}

export function channel(scene: T.Scene, asset: T.Group, rock: T.Texture, chop: T.Texture) {
  scene.add(cliffs(rock))
  const paint = new T.MeshStandardNodeMaterial({ side: T.DoubleSide })
  const kind = uv().x
  const lamp = smoothstep(4.9, 5, kind).mul(smoothstep(5, 5.1, kind).oneMinus())
  const glass = smoothstep(3.9, 4, kind).mul(smoothstep(4, 4.1, kind).oneMinus())
  const base = attribute('color', 'vec3')
  const local = positionLocal
  const salt = texture(chop, local.xz.add(local.y.mul(0.26)).mul(0.118)).b
  const streaks = texture(chop, local.xz.mul(0.26).add(local.y.mul(0.02))).b
  const tint = vec3(base).mul(salt.mul(0.27).add(0.82)).mul(streaks.mul(0.35).add(0.75))
  paint.colorNode = tint
  paint.roughnessNode = mix(salt.mul(0.31).add(0.29), 0.12, glass)
  paint.metalnessNode = glass.mul(0.38).add(0.18)
  const eye = normalize(cameraPosition.sub(positionWorld))
  const reflected = normalWorld.dot(eye).abs().oneMinus().pow(2)
  const cabin = smoothstep(5.18, 6.59, local.y)
  const pane = glass.mul(mix(0.45, 1.27, cabin)).mul(streaks.mul(0.25).add(0.85))
  paint.emissiveNode = tint
    .mul(lamp.mul(9).add(pane))
    .add(vec3(0.13, 0.22, 0.33).mul(reflected).mul(glass))
  const ship = modelMesh(asset, 'Kestrel')
  const tower = modelMesh(asset, 'Beacon')
  ship.material = tower.material = paint
  ship.castShadow = ship.receiveShadow = tower.castShadow = tower.receiveShadow = true
  const rockLight = islands[0]
  tower.position.set(rockLight.x, rockLight.high - 0.6, rockLight.z)
  scene.add(ship, tower)
  const radar = new T.Mesh(
    new T.BoxGeometry(2.5, 0.26, 0.36),
    new T.MeshStandardMaterial({ color: 0xebeee3 }),
  )
  radar.position.set(0, 7.81, -2.36)
  ship.add(radar)
  const beamGeo = new T.CylinderGeometry(0.46, 9, 119, 24, 1, true)
  beamGeo.translate(0, -59.5, 0)
  beamGeo.rotateX(-Math.PI * 0.5)
  const beamMat = new T.MeshBasicNodeMaterial({
    transparent: true,
    depthWrite: false,
    blending: T.AdditiveBlending,
    color: 0xffedca,
  })
  beamMat.opacityNode = uv().y.pow(3).mul(0.155)
  const beam = new T.Mesh(beamGeo, beamMat)
  beam.position.set(0, 19.42, 0)
  tower.add(beam)
  const lens = new T.PointLight(0xffb15e, 23, 14)
  lens.position.set(0, 4.85, 4.6)
  ship.add(lens)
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
    new T.MeshBasicMaterial({ map: new T.CanvasTexture(plate), transparent: true, depthWrite: false }),
  )
  label.position.set(1.34, 1.37, 9.972)
  label.scale.setScalar(0.65)
  label.rotation.x = -0.16
  ship.add(label)
  function update(b: Cutter) {
    ship.position.set(b.x, b.y - 0.26, b.z)
    ship.rotation.set(b.pitch, -b.heading, b.roll, 'YXZ')
    radar.rotation.y = b.time * 2.6
    beam.rotation.y = b.time * 0.57 - 0.32
  }
  return { ship, update }
}
