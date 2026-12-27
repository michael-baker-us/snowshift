import * as T from 'three/webgpu'
import {
  attribute,
  vec3,
  vec4,
  texture,
  uv,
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
import { length, section, height, center } from './pass.js'
import { surface } from './surface.js'
import { piste, snow } from './snow.js'

const dummy = new T.Object3D()
// Intersecting, curved foliage shells around the axis of each tree. All three
// silhouettes share one atlas. Secondary shells taper to avoid a dense crown.
function crown(column, near) {
  const verts = [],
    tex = [],
    indices = []
  const layers = near ? 26 : 8
  for (const angle of near ? [0, 0.76, -0.78] : [0]) {
    const base = verts.length / 3
    for (let j = 0; j <= layers; j++) {
      for (let i = 0; i <= 8; i++) {
        const u = i / 8,
          v = j / layers
        const x = (u - 0.5) * 5.56 * (angle ? 0.83 : 1)
        const z =
          Math.sin(v * 28 + column) * 0.21 * (1 - v) + Math.abs(x) * (0.17 + Math.cos(v * 26) * 0.132)
        const forward = angle === 0 ? 0.45 * (1 - v) : -0.23
        verts.push(
          x * Math.cos(angle) + z * Math.sin(angle),
          v * 11 - 0.21,
          z * Math.cos(angle) - x * Math.sin(angle) + forward,
        )
        tex.push(((angle ? (column + 1) % 3 : column) + 0.008 + 0.984 * u) / 3, v)
        const k = base + j * 9 + i
        if (i && j) indices.push(k - 10, k - 9, k, k - 10, k, k - 1)
      }
    }
  }
  const geo = new T.BufferGeometry()
  geo.setIndex(indices)
  geo.setAttribute('position', new T.Float32BufferAttribute(verts, 3))
  geo.setAttribute('uv', new T.Float32BufferAttribute(tex, 2))
  geo.computeVertexNormals()
  return geo
}

export function forest(scene, assets, powder, atlas, wake, air) {
  const lists = new Map(),
    heaps = {},
    ground = snow(powder, wake, air)
  const layer = surface(ground)
  scene.add(layer.mesh)
  const material = new T.MeshStandardNodeMaterial({
    vertexColors: true,
    roughness: 0.84,
    side: T.DoubleSide,
  })
  const c = attribute('color', 'vec3')
  const grain = texture(
    powder,
    positionWorld.xy.add(positionWorld.zz.mul(vec3(0.61, 0.08, 0).xy)).mul(0.38),
  ).g.sub(0.81)
  material.colorNode = vec3(1).add(grain.mul(1.36))
  material.emissiveNode = c
    .mul(smoothstep(0.78, 0.9, c.r))
    .mul(smoothstep(0.13, 0.33, c.b).oneMinus())
    .mul(smoothstep(0.24, 0.39, c.g).mul(1.65).add(0.19))
  const cloth = new T.MeshStandardNodeMaterial({
    vertexColors: true,
    side: T.DoubleSide,
    roughness: 0.88,
  })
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
  const shade = mix(vec3(0.38, 0.48, 0.63), vec3(0.86, 0.9, 1.03), smoothstep(0.12, 0.8, uv().y))
  const tipWeight = positionGeometry.xz.length().mul(0.42).clamp(0, 1)
  const bough = sin(positionGeometry.y.mul(3.72).add(positionGeometry.x).sub(air.clock.mul(3.6)))
  const flex = response.y.mul(tipWeight).mul(bough.mul(0.49).add(0.72))
  const lean = response.x.mul(uv().y.pow(2.4))
  foliage.positionNode = positionLocal.add(
    vec3(lean.add(flex), flex.mul(positionGeometry.x).mul(0.45), lean.mul(0.17).add(flex.mul(0.46))),
  )
  const coverage = smoothstep(0.17, 0.64, needles.g)
  const snowLoss = response.z.oneMinus().mul(coverage).mul(uv().y.oneMinus()).mul(0.58)
  // Clear only the sight line between the chase camera and sled.
  const sledPoint = uniform(new T.Vector3())
  const behind = positionWorld.z.sub(sledPoint.y)
  const inPath = smoothstep(0.85, 1.14, positionWorld.x.sub(sledPoint.x).abs())
    .oneMinus()
    .mul(smoothstep(0.12, 0.4, positionWorld.y.sub(sledPoint.z).sub(behind.mul(0.43))))
    .mul(smoothstep(2.9, 3.74, positionWorld.y.sub(sledPoint.z).sub(behind.mul(0.43))).oneMinus())
  const occlusion = smoothstep(0.17, 1.63, behind).mul(inPath)
  const visible = occlusion.lessThanEqual(interleavedGradientNoise(screenCoordinate)).select(1, 0)
  const trunk = new T.MeshStandardNodeMaterial({ vertexColors: true, roughness: 0.96, alphaTest: 0.4 })
  trunk.opacityNode = visible
  trunk.positionNode = positionLocal.add(
    vec3(positionGeometry.y.div(11).max(0).pow(2.4).mul(response.x), 0, 0),
  )
  foliage.colorNode = vec4(
    needles.rgb
      .mul(shade)
      .mul(mix(vec3(0.64, 0.76, 0.96), vec3(1.15, 1.02, 0.97), air.sun))
      .mul(snowLoss.oneMinus()),
    needles.a.mul(visible).mul(mix(1, smoothstep(0.117, 0.171, uv().y), response.w)),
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
    'Rock',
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
      : name === 'Cable' || name === 'Tower'
        ? new T.BoxGeometry()
        : assets.getObjectByName(name).geometry
    const mat =
      name === 'Trunk'
        ? trunk
        : name === 'Flag'
          ? cloth
          : tree
            ? foliage
            : geo.attributes.color
              ? material
              : wire
    if (tree || name === 'Flag' || name === 'Trunk') {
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
  function lift(index, time) {
    const d = index * length + 49
    const y = height(center(d), d) + 11.6
    const a = center(d)
    for (const s of [-1, 1]) {
      const x = a + s * 18
      put('Tower', x, y - 6 + s * 1.8, d, 0, 0.34, 12, 0.34)
      put('Tower', x, y + s * 1.8, d, 0, 0.35, 0.38, 5)
    }
    for (const s of [-1, 1]) {
      put('Cable', a, y, d + s * 2, 0, 142, 0.066, 0.066, 0.1)
      for (let k = -3; k <= 3; k++) {
        const u = (((time * 2.76 + 7) % 24) + 24 * k) * s
        put('Lift', a + u, y + u * 0.1 - 4, d + 2 * s, 0, 1)
      }
    }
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
        if (i % 3 === 0) lift(i, time)
        for (const p of l.items) {
          const dist = p.d - sled.d
          if (p.broken || dist < (p.type === 'Spruce' ? -10 : -4) || dist > 183) continue
          if (dist < 7) active.push(p)
          let type = p.type
          const dx = Math.abs(p.x - sled.x)
          if (type === 'Lodge' && dist < 0 && dx < 4.6 * p.scale) continue
          if (type === 'Spruce') {
            if (dx > Math.max(20, (dist + 10) * (0.75 * aspect + 0.19) + 6)) continue
            const variant = Math.abs(Math.floor(p.x * 413 + p.d * 201)) % 3
            const near = dist < 41 && dx < 25
            const yaw = Math.sin(p.x * 89.7) * 0.13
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
              near ? 1 : 0,
            )
            put(tree, p.x, p.y, p.d, yaw, p.scale)
            continue
          }
          if (type === 'Rock' && dist > 100) continue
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
      for (const obj of Object.values(heaps)) {
        obj.instanceMatrix.needsUpdate = true
        const motion = obj.geometry.attributes.weatherMotion
        if (motion) motion.needsUpdate = true
      }
    },
  }
}
