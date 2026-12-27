import { center, height } from './pass.js'
import * as T from 'three/webgpu'
import {
  attribute,
  texture,
  positionWorld,
  positionLocal,
  vec4,
  vec3,
  vec2,
  normalView,
  uniform,
  asin,
  atan,
  smoothstep,
  mix,
  normalize,
  cameraViewMatrix,
  sin,
  abs,
  float,
  cos,
  fwidth,
} from 'three/tsl'

export function snow(map) {
  map.wrapS = map.wrapT = T.MirroredRepeatWrapping
  map.anisotropy = 4
  const material = new T.MeshStandardNodeMaterial({ roughness: 0.74 })
  const point = positionWorld.xz
  const fine = texture(map, point.mul(0.84)).g.sub(0.82)
  const drift = texture(map, point.mul(vec2(0.062, 0.042))).g.sub(0.82)
  const crust = texture(map, point.mul(0.21).add(drift.mul(0.038))).g.sub(0.82)
  const lateral = attribute('lateral', 'float').add(crust.mul(0.11))
  const packed = smoothstep(5.5, 9.2, abs(lateral)).oneMinus()
  const u = lateral.add(sin(point.y.mul(0.103)).mul(1.8)).sub(2.15)
  const v = lateral.add(sin(point.y.mul(0.164).add(0.8)).mul(1.6)).add(1.33)
  const rut = smoothstep(0.045, 0.135, abs(abs(u).sub(0.81)).min(abs(abs(v).sub(0.76))))
    .oneMinus()
    .mul(packed)
  const rows = cos(lateral.mul(92))
    .mul(packed)
    .mul(smoothstep(0.015, 0.061, fwidth(lateral)).oneMinus())
  const value = fine
    .mul(0.83)
    .add(crust.mul(1.17))
    .add(drift.mul(0.68))
    .add(rows.mul(0.024))
    .sub(rut.mul(0.135))
  // Blue absorption in compressed snow, with a small warm, sharp reflection on ice.
  material.colorNode = vec3(0.78, 0.85, 0.94).mul(value.add(0.93)).mul(attribute('ao', 'float'))
  const bump = vec3(
    crust.mul(0.33).add(fine.mul(0.31)).add(rows.mul(0.023)),
    0,
    drift.mul(0.19).sub(fine.mul(0.33)),
  )
  material.normalNode = normalize(normalView.add(cameraViewMatrix.mul(vec4(bump, 0)).xyz))
  material.roughnessNode = float(0.72).sub(rut.mul(0.38)).add(drift)
  material.emissiveNode = vec3(0.58, 0.73, 0.91).mul(
    smoothstep(0.142, 0.177, fine).mul(smoothstep(0.05, 0.16, crust)),
  )
  return material
}
export function piste(material, start, end, items) {
  const points = [],
    indices = [],
    lateral = [],
    occlusion = []
  const cols = []
  for (let i = -50; i <= 50; i++)
    cols.push(i * 0.36 + Math.sign(i) * Math.pow(Math.max(0, Math.abs(i) - 31), 2) * 0.108)
  const w = cols.length
  const shaded = items.filter((p) => ['Lodge', 'Rock', 'Spruce'].includes(p.type))
  for (let j = 0; j <= (end - start) * 2; j++) {
    const d = start + j / 2
    const row = shaded.filter((p) => Math.abs(p.d - d) < 7)
    for (let i = 0; i < w; i++) {
      const u = cols[i],
        x = u + center(d)
      let contact = 0,
        drifts = 0
      for (const p of row) {
        const r = p.type === 'Lodge' ? 4.56 : p.type === 'Rock' ? 1.27 : 1.43
        const r2 = (r * p.scale) ** 2
        const t = ((x - p.x) ** 2 + (d - p.d) ** 2) / r2
        if (t < 3.6) {
          contact = Math.max(contact, Math.exp(-t * 1.39))
          drifts = Math.max(drifts, 0.26 * p.scale * Math.exp(-t * 0.68))
        }
      }
      const edge = Math.min(1, Math.max(0, (Math.abs(u) - 6) * 0.41))
      const roughness =
        0.12 * Math.sin(x * 2 + d) * Math.cos(1.76 * d - x * 0.83) + 0.14 * Math.sin(x * 0.82 + 0.38 * d)
      const groove = Math.min(
        Math.abs(Math.abs(u + Math.sin(d * -0.103) * 1.8 - 2.15) - 0.81),
        Math.abs(Math.abs(u + Math.sin(d * -0.164 + 0.8) * 1.6 + 1.33) - 0.76),
      )
      points.push(
        x,
        height(x, d) + drifts * edge + roughness * edge - 0.036 * Math.exp(-groove * groove * 18),
        -d,
      )
      occlusion.push(1 - 0.87 * contact - 0.1 * edge)
      lateral.push(u)
      const k = j * w + i
      if (i && j) indices.push(k - w - 1, k - w, k, k - w - 1, k, k - 1)
    }
  }
  const geo = new T.BufferGeometry()
  geo.setAttribute('position', new T.Float32BufferAttribute(points, 3))
  geo.setAttribute('ao', new T.Float32BufferAttribute(occlusion, 1))
  geo.setAttribute('lateral', new T.Float32BufferAttribute(lateral, 1))
  geo.setIndex(indices)
  geo.computeVertexNormals()
  const obj = new T.Mesh(geo, material)
  obj.receiveShadow = true
  return obj
}
export function panorama(map) {
  map.colorSpace = T.SRGBColorSpace
  map.wrapS = T.MirroredRepeatWrapping
  const material = new T.MeshBasicNodeMaterial({ side: T.BackSide, depthWrite: false, fog: false })
  const dir = normalize(positionLocal)
  const narrow = uniform(0)
  const y = asin(dir.y).mul(1.42).add(0.61)
  const x = atan(dir.x, dir.z.negate()).mul(0.47).add(0.415).sub(narrow.mul(0.094))
  const pixel = texture(map, vec2(x, y)).rgb
  const sun = vec2(x.sub(0.261).mul(3), y.sub(0.556)).length()
  const glow = smoothstep(0.005, 0.21, sun).oneMinus()
  material.colorNode = pixel.mul(1.18).add(vec3(3.5, 2.36, 1.21).mul(glow.pow(3)).mul(pixel.r))
  const sky = new T.Mesh(new T.SphereGeometry(340, 48, 24), material)
  sky.narrow = narrow
  sky.renderOrder = -1
  return sky
}
