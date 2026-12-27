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
} from 'three/tsl'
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
  for (const angle of near ? [0, 0.76, -0.78] : [0]) {
    const base = verts.length / 3
    for (let j = 0; j <= 8; j++) {
      for (let i = 0; i <= 8; i++) {
        const u = i / 8,
          v = j / 8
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
  const flutter = sin(
    air.wind.mul(1.52).sub(positionGeometry.x.mul(12)).add(positionGeometry.y.mul(1.6)),
  )
  cloth.positionNode = positionLocal.add(
    vec3(0, flutter.mul(0.048), flutter.mul(0.134)).mul(positionGeometry.x),
  )
  const foliage = new T.MeshBasicNodeMaterial({ side: T.DoubleSide, alphaTest: 0.4 })
  atlas.colorSpace = T.SRGBColorSpace
  const needles = texture(atlas)
  const shade = mix(vec3(0.38, 0.48, 0.63), vec3(0.86, 0.9, 1.03), smoothstep(0.12, 0.8, uv().y))
  foliage.positionNode = positionLocal.add(
    vec3(
      sin(positionLocal.z.mul(0.35).add(air.wind.mul(0.44)))
        .mul(uv().y.pow(3))
        .mul(0.135),
      0,
      0,
    ),
  )
  foliage.colorNode = vec4(
    needles.rgb.mul(shade).mul(mix(vec3(0.64, 0.76, 0.96), vec3(1.15, 1.02, 0.97), air.sun)),
    needles.a,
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
    const mat = name === 'Flag' ? cloth : tree ? foliage : geo.attributes.color ? material : wire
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
  let active = []
  return {
    syncWake: ground.userData.sync,
    snowHeight: (x, d) => layer.bedHeight(x, d).add(ground.userData.displacement(x, d)),
    get props() {
      return active
    },
    reset() {
      for (const list of lists.values()) for (const p of list.items) p.broken = p.struck = false
    },
    update(sled, time, aspect) {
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
      layer.follow(sled.d, lists)
      for (const obj of Object.values(heaps)) obj.count = 0
      active = []
      for (const [i, l] of lists) {
        if (i % 3 === 0) lift(i, time)
        for (const p of l.items) {
          const dist = p.d - sled.d
          if (p.broken || dist < -4 || dist > 183) continue
          if (dist < 7) active.push(p)
          let type = p.type
          const dx = Math.abs(p.x - sled.x)
          if (type === 'Lodge' && dist < 0 && dx < 4.6 * p.scale) continue
          if (type === 'Spruce') {
            if (dx > Math.max(20, (dist + 10) * (0.75 * aspect + 0.19) + 6)) continue
            if (dist < -0.75 && dx < 3.3 * p.scale) continue
            const variant = Math.abs(Math.floor(p.x * 413 + p.d * 201)) % 3
            const near = dist < 41 && dx < 25
            const yaw = Math.sin(p.x * 89.7) * 0.13
            if (near) put('Trunk', p.x, p.y, p.d, 0, p.scale)
            put((near ? 'Pine' : 'Far') + variant, p.x, p.y, p.d, yaw, p.scale)
            continue
          }
          if (type === 'Rock' && dist > 100) continue
          put(type, p.x, p.y, p.d, p.yaw, p.scale)
        }
      }
      for (const obj of Object.values(heaps)) obj.instanceMatrix.needsUpdate = true
    },
  }
}
