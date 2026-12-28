import { lines, parkLength } from './park.js'
import { density, width, rows, cutScale, bankScale } from './wake.js'
import { blanket, center, height, powderDepth } from './pass.js'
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
  cameraPosition,
  sin,
  uniform,
  smoothstep,
  mix,
  normalize,
  cameraViewMatrix,
  float,
  cos,
  fwidth,
} from 'three/tsl'

export function snow(map, wake, air, detail) {
  map.wrapS = map.wrapT = T.MirroredRepeatWrapping
  map.anisotropy = 4
  const material = new T.MeshStandardNodeMaterial({ roughness: 0.74 })
  const point = positionWorld.xz
  const fine = texture(map, point.mul(0.84)).g.sub(0.82)
  const drift = texture(map, point.mul(vec2(0.062, 0.042))).g.sub(0.82)
  const crust = texture(map, point.mul(0.21).add(drift.mul(0.038))).g.sub(0.82)
  // A longer crosswind pattern rides over the shorter wind-packed crust.
  // These coordinates stay in world space so the facets never follow the camera.
  const scoured = texture(
    detail,
    vec2(point.x.mul(0.31).add(point.y.mul(0.09)), point.y.mul(1.17).add(drift.mul(0.68))),
  )
  const grain = texture(detail, point.mul(0.86))
  const lateral = attribute('lateral', 'float').add(crust.mul(0.11))
  const field = new T.DataTexture(wake.data, width, rows, T.RGFormat)
  field.minFilter = field.magFilter = T.LinearFilter
  const origin = uniform(new T.Vector2())
  const contact = uniform(new T.Vector4())
  material.userData.sync = (sled) => {
    contact.value.set(
      sled.x,
      sled.d,
      1 / (1 + 2 * Math.max(0, sled.y - height(sled.x, sled.d))),
      sled.skiing || sled.board ? 2.25 : 1,
    )
    if (!wake.changed) return
    origin.value.set(wake.x, wake.d)
    field.needsUpdate = true
    wake.changed = false
  }
  const texel = vec2(1 / width, 1 / rows)
  const wakeUV = point.mul(vec2(1, -1)).sub(origin).mul(texel).mul(density)
  const mark = texture(field, wakeUV)
  const depth = mark.r
  const lip = mark.g
  const elevation = (uv) => {
    const f = texture(field, uv).level(0)
    return f.g.mul(bankScale).sub(f.r.mul(cutScale))
  }
  material.userData.displacement = (x, d) => elevation(vec2(x, d).sub(origin).mul(texel).mul(density))
  const slopeX = elevation(wakeUV.sub(texel.mul(vec2(1, 0)))).sub(
    elevation(wakeUV.add(texel.mul(vec2(1, 0)))),
  )
  const slopeZ = elevation(wakeUV.add(texel.mul(vec2(0, 1)))).sub(
    elevation(wakeUV.sub(texel.mul(vec2(0, 1)))),
  )
  const relief = vec3(slopeX, 0, slopeZ)
    .mul(density * 0.5)
    .clamp(-0.86, 0.86)
  const vertexUV = positionLocal.xz.mul(vec2(1, -1)).sub(origin).mul(texel).mul(density)
  const powder = attribute('powder', 'float')
  const ripple = texture(map, positionLocal.xz.mul(vec2(0.18, 0.36)))
    .level(4)
    .g.sub(0.82)
  const close = smoothstep(1.7, 3, positionLocal.z.negate().sub(contact.y)).oneMinus()
  const local = texture(field, vertexUV).level(0)
  const dunes = texture(detail, vec2(positionLocal.x.mul(0.061), positionLocal.z.mul(0.172)))
    .level(1)
    .r.sub(0.5)
  const bed = ripple
    .mul(powder.mul(0.23).add(0.11))
    .mul(close)
    .add(dunes.mul(powder.mul(0.079).add(0.014)))
    .mul(local.r.mul(5).oneMinus().max(0))
  const roughBank = local.g.mul(bankScale).mul(ripple.mul(2.15).add(1))
  material.positionNode = positionLocal.add(vec3(0, bed.add(roughBank).sub(local.r.mul(cutScale)), 0))
  const packed = powder.oneMinus()
  const rowsOfSnow = cos(lateral.mul(92).add(drift.mul(4)))
    .mul(packed)
    .mul(smoothstep(0.015, 0.061, fwidth(lateral)).oneMinus())
  // The floor of a rut is still snow. Change grain, tint and gloss rather
  // than subtracting compaction directly from the albedo.
  const pressed = smoothstep(0.01, 0.41, depth)
  const shoulder = smoothstep(0.005, 0.22, lip)
  const value = fine
    .mul(0.55)
    .add(scoured.r.sub(0.5).mul(powder.mul(0.2).add(0.106)))
    .add(grain.r.sub(0.5).mul(0.096))
    .add(crust.mul(0.76))
    .add(drift.mul(0.76))
    .add(rowsOfSnow.mul(0.048))
    .mul(pressed.mul(-0.63).add(1))
    .add(0.99)
    .add(powder.mul(0.071))
    .add(shoulder.mul(0.18))
    .clamp(0.72, 1.27)
  const tint = mix(vec3(0.81, 0.89, 0.98), vec3(0.62, 0.78, 0.94), pressed)
  // A depression collects less skylight near the foot of the raised rim.
  const cavity = smoothstep(0.04, 0.23, depth).mul(shoulder.oneMinus()).mul(0.14)
  const offset = point.mul(vec2(1, -1)).sub(contact.xy).mul(vec2(0.56, 0.42)).mul(contact.w)
  const occlusion = smoothstep(0.02, 1, offset.dot(offset)).oneMinus().mul(contact.z)
  material.colorNode = tint
    .mul(value)
    .mul(cavity.oneMinus())
    .mul(attribute('ao', 'float'))
    .mul(occlusion.mul(-0.56).add(1))
  if (air.dye) {
    const dyeUV = vec2(point.x.div(24).add(0.5), point.y.negate().div(parkLength * lines.length))
    const ink = texture(air.dye, dyeUV.add(grain.gb.sub(0.5).mul(vec2(0.004, 0.0004))))
      .r.mul(air.park)
      .mul(grain.r.mul(0.27).add(0.82))
      .mul(pressed.mul(-0.34).add(1))
      .clamp()
    material.colorNode = material.colorNode.mul(mix(vec3(1), vec3(0.012, 0.35, 0.89), ink))
  }
  const driftUV = point.mul(vec2(0.18, 0.36))
  const h = texture(map, driftUV).level(4).g
  const rippleNormal = vec3(
    h.sub(texture(map, driftUV.add(vec2(0.012, 0))).level(4).g),
    0,
    h.sub(texture(map, driftUV.add(vec2(0, 0.012))).level(4).g).mul(1.7),
  )
  const facets = scoured.gb.sub(0.5).mul(powder.mul(0.16).add(0.051)).add(grain.gb.sub(0.5).mul(0.079))
  const bump = rippleNormal
    .mul(powder.mul(0.94).add(0.79))
    .mul(smoothstep(0.014, 0.074, fwidth(point).length()).oneMinus())
    .add(vec3(facets.x, 0, facets.y))
    .add(
      vec3(
        crust.mul(0.58).add(fine.mul(0.47)).add(rowsOfSnow.mul(0.042)),
        0,
        drift.mul(0.37).sub(fine.mul(0.45)),
      ),
    )
    .mul(shoulder.mul(1.5).add(powder).add(1))
    .mul(pressed.mul(-0.68).add(1))
  material.normalNode = normalize(normalView.add(cameraViewMatrix.mul(vec4(bump.add(relief), 0)).xyz))
  material.roughnessNode = float(0.69)
    .add(powder.mul(0.19))
    .add(grain.r.sub(0.5).mul(0.18))
    .add(shoulder.mul(0.1))
    .sub(pressed.mul(0.24))
    .add(drift.mul(0.55))
    .clamp(0.46, 1)
  // A sparse glint appears only at a matching view angle. Minification
  // naturally discards it as neighbouring crystals merge in the mip chain.
  const sight = normalize(positionWorld.sub(cameraPosition))
  const flicker = sin(sight.z.mul(78).add(sight.x.mul(29)).add(grain.r.mul(27)))
  const glint = smoothstep(0.74, 0.95, grain.a)
    .mul(smoothstep(0.62, 0.98, flicker))
    .mul(air.sun)
    .mul(pressed.mul(-0.71).add(1))
  const clear = positionWorld.sub(air.porch.xyz)
  const amber = vec3(0.42, 0.164, 0.033).mul(smoothstep(0.42, 13.1, clear.dot(clear)).oneMinus().pow(2))
  material.emissiveNode = vec3(0.58, 0.73, 0.91)
    .mul(
      smoothstep(0.114, 0.172, fine)
        .mul(smoothstep(0.04, 0.14, crust))
        .mul(air.sun)
        .add(shoulder.mul(0.13))
        .add(pressed.mul(0.042)),
    )
    .add(air.solar.add(0.66).mul(glint))
    .mul(air.night.mul(-0.8).add(1))
    .add(air.spill)
    .add(amber.mul(air.lampStrength).mul(air.porch.w))
  if (air.dye) {
    // Broad pools under the two floodlight towers, repeated with the venue.
    const along = point.y.negate().mod(parkLength)
    const lamp = (x, d) =>
      smoothstep(0, 370, vec2(point.x.sub(x), along.sub(d)).length().pow(2)).oneMinus()
    const spill = lamp(6, 24).add(lamp(-6, 45)).mul(air.park).mul(air.night)
    material.emissiveNode = material.emissiveNode.add(vec3(0.11, 0.16, 0.23).mul(spill))
  }
  return material
}
// Build a full-resolution tile incrementally while it is outside the view.
export function* buildPiste(material, start, end, items) {
  const points = [],
    indices = [],
    lateral = [],
    loose = [],
    occlusion = []
  const cols = []
  for (let i = -50; i <= 50; i++)
    cols.push(i * 0.36 + Math.sign(i) * Math.pow(Math.max(0, Math.abs(i) - 31), 2) * 0.108)
  const w = cols.length
  const shaded = items.filter((p) => ['Lodge', 'Rock', 'Spruce', 'Snag', 'Birch'].includes(p.type))
  for (let j = 0; j <= (end - start) * 2; j++) {
    if (j && j % 10 === 0) yield
    const d = start + j / 2
    const row = shaded.filter((p) => Math.abs(p.d - d) < 7)
    for (let i = 0; i < w; i++) {
      const u = cols[i],
        x = u + center(d)
      let pillow = 0
      let contact = 0,
        drifts = 0
      for (const p of row) {
        const r = p.type === 'Lodge' ? 4.56 : p.type === 'Rock' ? 1.27 : 1.43
        const r2 = (r * p.scale) ** 2
        const t = ((x - p.x) ** 2 + (d - p.d) ** 2) / r2
        if (t < 3.6) {
          contact = Math.max(contact, Math.exp(-t * 1.39))
          drifts = Math.max(drifts, 0.26 * p.scale * Math.exp(-t * 0.68))
          if (p.type !== 'Lodge') {
            const lee = 0.5 + 0.5 * Math.cos(2.2 * (x - p.x) + 0.73 * (d - p.d))
            const depth = p.type === 'Rock' ? 0.27 : 0.15
            pillow = Math.max(pillow, depth * (0.72 + lee * 0.56) * Math.exp(-t * 1.39))
          }
        }
      }
      const edge = Math.min(1, Math.max(0, (Math.abs(u) - 6) * 0.41))
      const roughness =
        0.12 * Math.sin(x * 2 + d) * Math.cos(1.76 * d - x * 0.83) + 0.14 * Math.sin(x * 0.82 + 0.38 * d)
      const depth = powderDepth(x, d)
      points.push(
        x,
        height(x, d) + drifts * edge + pillow + roughness * edge * edge * 0.54 + blanket(depth),
        -d,
      )
      loose.push(depth)
      occlusion.push(1 - 0.87 * contact - 0.1 * edge)
      lateral.push(u)
      const k = j * w + i
      if (i && j) indices.push(k - w - 1, k - w, k, k - w - 1, k, k - 1)
    }
  }
  const geo = new T.BufferGeometry()
  geo.setAttribute('position', new T.Float32BufferAttribute(points, 3))
  geo.setAttribute('powder', new T.Float32BufferAttribute(loose, 1))
  geo.setAttribute('ao', new T.Float32BufferAttribute(occlusion, 1))
  geo.setAttribute('lateral', new T.Float32BufferAttribute(lateral, 1))
  geo.setIndex(indices)
  geo.computeVertexNormals()
  const obj = new T.Mesh(geo, material)
  obj.receiveShadow = true
  return obj
}

export function piste(...args) {
  const builder = buildPiste(...args)
  let step
  do step = builder.next()
  while (!step.done)
  return step.value
}
