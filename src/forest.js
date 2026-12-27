import * as T from 'three/webgpu'
import {
  attribute,
  vec3,
  vec4,
  texture,
  normalView,
  positionWorld,
  smoothstep,
  mix,
  positionGeometry,
  positionLocal,
  sin,
  interleavedGradientNoise,
  screenCoordinate,
  uniform,
} from 'three/tsl'
import { sway, resetTree } from './wind.js'
import { hearth } from './hearth.js'
import { surfaces } from './materials.js'
import { cableGeometry, lift } from './lift.js'
import { length, section, height, center, random } from './pass.js'
import { surface } from './surface.js'
import { piste, snow } from './snow.js'

const dummy = new T.Object3D()
// Intersecting, curved foliage shells around the axis of each tree. All three
// silhouettes share one atlas. Secondary shells taper to avoid a dense crown.
function crown(column, near) {
  const verts = [],
    tex = [],
    coverage = [],
    indices = []
  const layers = near ? 18 : 8
  for (const angle of near ? [0, 0.595, -0.608] : [0]) {
    const base = verts.length / 3
    for (let j = 0; j <= layers; j++) {
      for (let i = 0; i <= 8; i++) {
        const u = i / 8,
          v = j / layers
        const x = (u - 0.5) * 5.56 * (angle ? 0.78 : 1)
        const z =
          Math.sin(v * 19 + column) * 0.11 * (1 - v) + Math.abs(x) * (0.15 + Math.cos(v * 15) * 0.08)
        const forward = angle === 0 ? 0.17 * (1 - v) : -0.065
        verts.push(
          x * Math.cos(angle) + z * Math.sin(angle),
          v * 11 - 0.21,
          z * Math.cos(angle) - x * Math.sin(angle) + forward,
        )
        tex.push(((angle ? (column + 1) % 3 : column) + 0.008 + 0.984 * u) / 3, v)
        coverage.push(1, 0)
        const k = base + j * 9 + i
        if (i && j) indices.push(k - 10, k - 9, k, k - 10, k, k - 1)
      }
    }
  }
  // Short curved boughs at staggered azimuths give the near trees real
  // parallax. Select individual branch bands from the same needle atlas.
  if (near) {
    const rand = random(359 + column * 41)
    for (let b = 0; b < 44; b++) {
      const a = b * 2.4 + rand() * 0.6
      const h = 1.61 + b * 0.16 + rand() * 0.36
      const reach = (2.89 - h * 0.227) * (0.72 + 0.31 * rand())
      const cell = (column + b) % 3
      const v = 0.21 + rand() * 0.345
      const base = verts.length / 3
      for (let j = 0; j <= 4; j++) {
        for (let i = 0; i <= 4; i++) {
          const u = i / 4,
            w = j / 4 - 0.5
          const r = 0.08 + reach * u
          const y = h - u * (0.18 + reach * 0.124) - u * u * 0.29 + w * (0.61 + 0.34 * reach)
          const k = base + 5 * j + i
          const z = (w * w * -0.88 + w * 0.84) * u + 0.14 * Math.sin(3 * u + a)
          verts.push(r * Math.cos(a) - z * Math.sin(a), y, r * Math.sin(a) + z * Math.cos(a))
          tex.push((cell + 0.5 + (b % 2 ? 1 : -1) * (0.025 + u * 0.444)) / 3, v + w * 0.111)
          coverage.push(j === 0 || j === 4 || i === 4 ? 0 : 1, 1)
          if (i && j) indices.push(k - 6, k - 5, k, k - 6, k, k - 1)
        }
      }
    }
  }
  const geo = new T.BufferGeometry()
  geo.setAttribute('branch', new T.Float32BufferAttribute(coverage, 2))
  geo.setIndex(indices)
  geo.setAttribute('position', new T.Float32BufferAttribute(verts, 3))
  geo.setAttribute('uv', new T.Float32BufferAttribute(tex, 2))
  geo.computeVertexNormals()
  return geo
}

export function forest(scene, assets, powder, atlas, wake, air, detail, peaks, spindrift) {
  const smoke = hearth(scene, spindrift, air)
  const lists = new Map(),
    heaps = {},
    ground = snow(powder, wake, air, detail)
  const layer = surface(ground)
  scene.add(layer.mesh)
  const { prop, coach, stone, bark: trunk, clothColor } = surfaces(detail, peaks, atlas, air)
  const cloth = new T.MeshStandardNodeMaterial({ side: T.DoubleSide, roughness: 0.86 })
  cloth.colorNode = clothColor
  const response = attribute('weatherMotion', 'vec4')
  const tip = smoothstep(0.05, 0.59, positionGeometry.x)
  const flutter = sin(
    air.clock.mul(10.1).sub(positionGeometry.x.mul(14)).add(positionGeometry.y.mul(1.6)).add(response.y),
  )
  cloth.positionNode = positionLocal.add(
    vec3(0, flutter.mul(0.043), flutter.mul(0.106).add(0.053)).mul(tip).mul(response.x),
  )
  const foliage = new T.MeshBasicNodeMaterial({ side: T.DoubleSide, alphaTest: 0.4 })
  atlas.colorSpace = T.SRGBColorSpace
  const needles = texture(atlas)
  const branch = attribute('branch', 'vec2')
  const level = positionGeometry.y.div(11).clamp()
  const shade = mix(vec3(0.29, 0.39, 0.51), vec3(0.83, 0.91, 1.02), smoothstep(0.054, 0.77, level))
  const rim = smoothstep(-1.75, 0.54, positionGeometry.x).oneMinus().mul(level.mul(0.52).add(0.42))
  const backlight = vec3(0.59, 0.365, 0.112).mul(rim).mul(air.sun)
  const variation = texture(detail, positionWorld.xy.mul(0.44)).r.mul(0.33).add(0.84)
  const tipWeight = positionGeometry.xz.length().mul(0.42).clamp(0, 1)
  const bough = sin(positionGeometry.y.mul(3.72).add(positionGeometry.x).sub(air.clock.mul(3.6)))
  const flex = response.y.mul(tipWeight).mul(bough.mul(0.49).add(0.72))
  const lean = response.x.mul(level.pow(2.4))
  foliage.positionNode = positionLocal.add(
    vec3(lean.add(flex), flex.mul(positionGeometry.x).mul(0.45), lean.mul(0.17).add(flex.mul(0.46))),
  )
  const coverage = smoothstep(0.17, 0.64, needles.g)
  const snowLoss = response.z.oneMinus().mul(coverage).mul(level.oneMinus()).mul(0.58)
  // Clear only the sight line between the chase camera and sled.
  const sledPoint = uniform(new T.Vector3())
  const behind = positionWorld.z.sub(sledPoint.y)
  const inPath = smoothstep(0.85, 1.14, positionWorld.x.sub(sledPoint.x).abs())
    .oneMinus()
    .mul(smoothstep(0.12, 0.4, positionWorld.y.sub(sledPoint.z).sub(behind.mul(0.43))))
    .mul(smoothstep(2.9, 3.74, positionWorld.y.sub(sledPoint.z).sub(behind.mul(0.43))).oneMinus())
  const occlusion = smoothstep(0.17, 1.63, behind).mul(inPath)
  const visible = occlusion.lessThanEqual(interleavedGradientNoise(screenCoordinate)).select(1, 0)
  trunk.opacityNode = visible
  trunk.positionNode = positionLocal.add(
    vec3(
      positionGeometry.y
        .div(11)
        .max(0)
        .pow(2.4)
        .mul(response.x)
        .add(response.y.mul(positionGeometry.y.max(0).pow(2))),
      0,
      0,
    ),
  )
  foliage.colorNode = vec4(
    needles.rgb
      .mul(shade.add(backlight))
      .mul(variation)
      .mul(mix(vec3(0.64, 0.76, 0.96), vec3(1.15, 1.02, 0.97), air.sun))
      .mul(snowLoss.oneMinus()),
    needles.a
      .mul(visible)
      .mul(branch.x)
      .mul(mix(1, smoothstep(0.072, 0.135, level), response.w))
      .mul(mix(1, response.w.mul(smoothstep(0.1, 0.34, normalView.z.abs())), branch.y)),
  )
  const wire = new T.MeshStandardMaterial({ color: 0x182638 })
  for (const name of [
    'Pine0',
    'Pine1',
    'Pine2',
    'Far0',
    'Far1',
    'Far2',
    'Trunk',
    'Scrub',
    'Rock0',
    'Rock1',
    'Rock2',
    'Flag',
    'Lodge',
    'Lift',
    'Fence',
    'Cable',
    'Tower',
  ]) {
    const tree = name.startsWith('Pine') || name.startsWith('Far')
    const geo = tree
      ? crown(Number(name.at(-1)), name.startsWith('Pine'))
      : name === 'Cable'
        ? cableGeometry()
        : assets.getObjectByName(name).geometry
    const mat =
      name === 'Trunk' || name === 'Scrub'
        ? trunk
        : name === 'Flag'
          ? cloth
          : tree
            ? foliage
            : name === 'Cable'
              ? wire
              : name === 'Lift'
                ? coach
                : name.startsWith('Rock')
                  ? stone
                  : prop
    if (tree || name === 'Flag' || name === 'Trunk' || name === 'Scrub') {
      geo.setAttribute(
        'weatherMotion',
        new T.InstancedBufferAttribute(new Float32Array(420 * 4), 4).setUsage(T.DynamicDrawUsage),
      )
    }
    const obj = new T.InstancedMesh(geo, mat, 420)
    obj.frustumCulled = false
    obj.castShadow = !name.startsWith('Far')
    obj.receiveShadow = true
    obj.count = 0
    scene.add(obj)
    heaps[name] = obj
  }
  function put(type, x, y, d, ry, sx, sy = sx, sz = sx, rz = 0, rx = 0) {
    const mesh = heaps[type]
    dummy.position.set(x, y, -d)
    dummy.rotation.set(rx, ry, rz, 'YXZ')
    dummy.scale.set(sx, sy, sz)
    dummy.updateMatrix()
    mesh.setMatrixAt(mesh.count++, dummy.matrix)
  }
  let active = [],
    lastShed = -1
  const trees = []
  return {
    syncWake: ground.userData.sync,
    snowHeight: (x, d) => layer.bedHeight(x, d).add(ground.userData.displacement(x, d)),
    get props() {
      return active
    },
    reset() {
      lastShed = -1
      for (const list of lists.values())
        for (const p of list.items) {
          p.broken = p.struck = false
          if (p.type === 'Spruce') resetTree(p)
        }
    },
    update(sled, time, aspect, dt, release) {
      const from = Math.floor((sled.d - 16) / length)
      const to = Math.floor((sled.d + 196) / length)
      for (const [i, l] of lists)
        if (i < from || i > to) {
          scene.remove(l.mesh)
          l.mesh.geometry.dispose()
          lists.delete(i)
        }
      for (let i = from; i <= to; i++) {
        if (lists.has(i)) continue
        const items = section(i)
        // Neighboring trees also shape snow at the shared section boundary.
        const nearby = [...section(i - 1), ...items, ...section(i + 1)]
        const mesh = piste(ground, i * length, (i + 1) * length, nearby)
        lists.set(i, { mesh, items })
        scene.add(mesh)
      }
      sledPoint.value.set(sled.x, -sled.d, sled.y)
      layer.follow(sled.d, lists)
      trees.length = 0
      for (const l of lists.values())
        for (const p of l.items) {
          if (p.type === 'Spruce' && Math.abs(p.x - sled.x) < 32 && p.d - sled.d < 55) trees.push(p)
        }
      air.flow.update(time, sled, trees)
      sled.wind = air.flow.at(sled.x, sled.d, Math.max(0, sled.y - height(sled.x, sled.d)))
      function shed(...args) {
        lastShed = time
        release(...args)
      }
      for (const obj of Object.values(heaps)) obj.count = 0
      active = []
      for (const [i, l] of lists) {
        if (i % 3 === 0) lift(put, i, time, sled.wind)
        for (const p of l.items) {
          const dist = p.d - sled.d
          if (p.broken || dist < (p.type === 'Spruce' ? -10 : -4) || dist > 183) continue
          if (dist < 7) active.push(p)
          let type = p.type
          const dx = Math.abs(p.x - sled.x)
          if (type === 'Lodge' && dist < 0 && dx < 4.6 * p.scale) continue
          if (
            (type === 'Spruce' || type === 'Rock') &&
            dx < 18 &&
            dist < 40 &&
            Math.abs(p.x - center(p.d)) > 8.8
          ) {
            const a = p.x * 51.32 + p.d * 27.19
            const x = p.x + Math.cos(a) * 1.12
            const d = p.d + Math.sin(a) * 1.18
            const w = air.flow.at(x, d, 0.68)
            heaps.Scrub.geometry.attributes.weatherMotion.setXYZW(heaps.Scrub.count, 0, w * 0.021, 0, 0)
            put('Scrub', x, height(x, d) + 0.19, d, a, 0.88 + 0.42 * Math.sin(a * 1.5))
          }
          if (type === 'Spruce') {
            if (dx > Math.max(20, (dist + 10) * (0.75 * aspect + 0.19) + 6)) continue
            const variant = Math.abs(Math.floor(p.x * 413 + p.d * 201)) % 3
            const near = dist < 39 && dx < 23
            const yaw = Math.sin(p.x * 89.7) * 0.34
            const tree = (near ? 'Pine' : 'Far') + variant
            const shedNow = near && dist > 2 && dist < 30 && dx < 15 && time - lastShed > 0.36
            sway(p, air.flow, dt, shedNow ? shed : null)
            if (near) {
              heaps.Trunk.geometry.attributes.weatherMotion.setXYZW(
                heaps.Trunk.count,
                p.bend * p.scale,
                0,
                0,
                0,
              )
              put('Trunk', p.x, p.y, p.d, 0, p.scale)
            }
            heaps[tree].geometry.attributes.weatherMotion.setXYZW(
              heaps[tree].count,
              p.bend * p.scale,
              p.flex * p.scale,
              p.charge,
              near ? Math.min(1, (39 - dist) * 0.095) : 0,
            )
            put(tree, p.x, p.y, p.d, yaw, p.scale * (1 + 0.133 * Math.sin(p.x * 62)), p.scale, p.scale)
            continue
          }
          if (type === 'Rock') {
            if (dist > 94 || dx > Math.max(18, (dist + 10) * (0.73 * aspect + 0.19) + 6)) continue
            type += Math.abs(Math.floor(p.x * 93 + p.d * 31)) % 3
          }
          if (type === 'Lodge') {
            const sill = p.y + 1.05 * p.scale
            put(type, p.x, sill, p.d, p.yaw, p.scale)
            if (dist < 100) smoke.emit(p, sill, time, dist)
            continue
          }
          if (type === 'Flag') {
            const wind = air.flow.at(p.x, p.d, 2.4)
            heaps.Flag.geometry.attributes.weatherMotion.setXYZW(
              heaps.Flag.count,
              wind * 0.16,
              p.d * 0.34,
              0,
              1,
            )
          }
          put(type, p.x, p.y, p.d, p.yaw, p.scale)
        }
      }
      smoke.sync()
      for (const obj of Object.values(heaps)) {
        obj.instanceMatrix.needsUpdate = true
        const motion = obj.geometry.attributes.weatherMotion
        if (motion) motion.needsUpdate = true
      }
    },
  }
}
