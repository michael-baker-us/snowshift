import * as T from 'three/webgpu'
import {
  cameraPosition,
  cos,
  float,
  mix,
  normalize,
  positionGeometry,
  positionWorld,
  screenUV,
  sin,
  smoothstep,
  texture,
  uniform,
  varying,
  vec2,
  vec3,
} from 'three/tsl'
import { clamp } from '../shared/math.ts'
import { islands, shore } from './chart.ts'
import { waves, type Cutter } from './navigation.ts'
import type { Atmosphere } from './sky.ts'

function field(size: number) {
  const data = new Uint8Array(size * size)
  const map = new T.DataTexture(data, size, size, T.RedFormat)
  map.minFilter = map.magFilter = T.LinearFilter
  map.needsUpdate = true
  return { map, data }
}
function surf() {
  const n = 1024
  const { map, data } = field(n)
  for (const p of islands) {
    const r = p.radius * 1.3 + 19
    for (let i = Math.max(0, Math.floor(512 + p.z - r)); i < Math.min(n, 512 + p.z + r); i++) {
      for (let j = Math.max(0, Math.floor(512 + p.x - r)); j < Math.min(n, 512 + p.x + r); j++) {
        const dx = j - 512 - p.x,
          dz = i - 512 - p.z
        const d = Math.hypot(dx, dz) - shore(p, Math.atan2(dz, dx))
        data[i * n + j] = Math.max(data[i * n + j], 255 * clamp(1 - d / 14, 0, 1))
      }
    }
  }
  return map
}

// Keep prop wash in world space after the helm changes direction. Wake
// segments move out along the old beam and break up as they age.
export function wash() {
  const n = 384,
    scale = 2.5
  const { data, map } = field(n)
  const centre = uniform(new T.Vector2())
  let last = -1
  const trail: { x: number; z: number; s: number; c: number; t: number; power: number }[] = []
  function stamp(x: number, z: number, r: number, k: number) {
    const cx = (x - centre.value.x) * scale + n / 2,
      cz = (z - centre.value.y) * scale + n / 2
    r *= scale
    for (let i = Math.max(0, Math.floor(cz - r)); i < Math.min(n, cz + r); i++) {
      const q = (i - cz) ** 2
      for (let j = Math.max(0, Math.floor(cx - r)); j < Math.min(n, cx + r); j++) {
        const a = 1 - ((j - cx) ** 2 + q) / (r * r)
        if (a > 0) data[i * n + j] = Math.max(data[i * n + j], Math.min(255, a * k))
      }
    }
  }
  function paint(b: Cutter) {
    if (b.time - last < 0.058 && b.time >= last) return
    if (b.time < last) trail.length = 0
    last = b.time
    data.fill(0)
    centre.value.set(b.x, b.z)
    const s = Math.sin(b.heading),
      c = Math.cos(b.heading)
    const speed = Math.abs(b.speed)
    trail.push({
      x: b.x,
      z: b.z,
      s,
      c,
      t: b.time,
      power: Math.min(1, speed * 0.095 + Math.abs(b.rpm) * 0.37),
    })
    while (b.time - trail[0].t > 13) trail.shift()
    for (const p of trail) {
      const age = b.time - p.t
      const power = Math.sqrt(p.power) * (1 - age / 13) ** 1.28
      const r = 3 + age * 1.9
      for (const side of [-1, 1]) {
        stamp(p.x + side * r * p.c, p.z + side * r * p.s, 1.05 + age * 0.46, 248 * power)
      }
      stamp(p.x - 10 * p.s, p.z + 10 * p.c, 3.23 + age * 0.49, 316 * power)
    }
    for (let f = -10; f <= 10; f++) {
      const w = 3 - Math.max(0, f - 4) * 0.45
      const k = clamp(0.21 + speed * 0.08 + b.slam * 0.45, 0, 1)
      for (const side of [-1, 1])
        stamp(b.x + f * s + side * w * c, b.z - f * c + side * w * s, 1.65 + 0.47 * b.slam, k * 343)
    }
    map.needsUpdate = true
  }
  const q = positionWorld.xz.sub(centre).mul(scale / n)
  const value = texture(map, q.add(0.5)).r.mul(
    smoothstep(0.39, 0.49, q.abs().x.max(q.abs().y)).oneMinus(),
  )
  return { paint, value }
}

export function ocean(air: Atmosphere, chop: T.Texture, mirror: T.Texture, mobile: boolean) {
  // A graded mesh reserves most vertices for the first few wavelengths.
  const n = mobile ? 222 : 312
  const grid = new T.PlaneGeometry(2, 2, n, n)
  grid.rotateX(-Math.PI / 2)
  const pos = grid.attributes.position
  const curve = (x: number) => x * (55 + 128 * x ** 4 + 1800 * x ** 12)
  for (let i = 0; i < pos.count; i++) pos.setXYZ(i, curve(pos.getX(i)), 0, curve(pos.getZ(i)))
  const mat = new T.MeshBasicNodeMaterial({ side: T.DoubleSide, fog: false })
  const mesh = new T.Mesh(grid, mat)
  mesh.frustumCulled = false
  const origin = uniform(new T.Vector2())
  const xz = positionGeometry.xz.add(origin)
  let height: T.Node<'float'> = float(0),
    dx: T.Node<'float'> = float(0),
    dz: T.Node<'float'> = float(0),
    sharp: T.Node<'float'> = float(0)
  for (const w of waves) {
    const phase = xz.dot(vec2(w.x, w.z)).add(w.phase).sub(air.time.mul(w.omega))
    const s = sin(phase)
    const derivative = cos(phase).mul(s.mul(0.36).add(1)).mul(w.a)
    height = height.add(s.add(s.mul(s).sub(0.5).mul(0.18)).mul(w.a))
    dx = dx.add(derivative.mul(w.x))
    dz = dz.add(derivative.mul(w.z))
    sharp = sharp.add(s.mul(w.a * Math.hypot(w.x, w.z)))
  }
  mat.positionNode = vec3(xz.x, height.mul(air.swell), xz.y)
  const slope = varying(vec2(dx, dz)).mul(air.swell)
  const ridge = varying(sharp).mul(air.swell)
  const p = positionWorld.xz
  const eye = cameraPosition.sub(positionWorld)
  const v = normalize(eye)
  const d = eye.length()
  const wake = wash()
  const shoreUV = p.div(1024)
  const coast = texture(surf(), shoreUV.add(0.5)).r.mul(
    smoothstep(0.46, 0.5, shoreUV.abs().x.max(shoreUV.abs().y)).oneMinus(),
  )
  const t = air.time
  const swell = air.swell
  const broad = texture(chop, p.mul(0.0106).sub(vec2(t.mul(0.006), t.mul(0.024))))
  const chopA = texture(chop, p.mul(0.047).add(broad.xy.mul(0.046)).sub(vec2(0.01, 0.051).mul(t)))
  const chopB = texture(chop, vec2(p.y, p.x.negate()).mul(0.128).sub(vec2(0.076, 0.017).mul(t)))
  const ripple = texture(chop, p.mul(0.46).add(chopA.xy.mul(0.03)).sub(vec2(-0.052, 0.127).mul(t)))
  const micro = broad.xy
    .sub(0.5)
    .mul(0.69)
    .add(chopA.xy.sub(0.5))
    .add(chopB.yx.sub(0.5).mul(0.54))
    .add(ripple.xy.sub(0.5).mul(0.32))
  const detail = micro
    .mul(swell.mul(0.26).add(0.22))
    .mul(float(1).sub(smoothstep(35, 355, d).mul(0.68)))
  const grad = slope.add(detail)
  const normal = normalize(vec3(grad.x.negate(), 1, grad.y.negate()))
  const facing = v.dot(normal).abs().clamp(0, 1)
  const reflected = normal.mul(normal.dot(v).mul(2)).sub(v)
  const spec = reflected.dot(air.sun).max(0)
  const fresnel = facing.oneMinus().pow(4.4).mul(0.75).add(0.065)
  // Distort a low-resolution reflection with the wind waves, while
  // retaining a distinct dark contact at the waterline.
  const distortion = grad.mul(vec2(0.122, 0.24)).mul(float(1).sub(smoothstep(25, 260, d).mul(0.75)))
  const projected = vec2(screenUV.x, screenUV.y.oneMinus()).add(distortion).clamp(0.002, 0.998)
  const reflection = texture(mirror, projected).rgb
  const diffuse = normal.dot(air.sun).mul(0.6).add(0.4).clamp(0, 1)
  const transmission = smoothstep(0.03, 0.44, ridge.add(positionWorld.y.mul(0.052))).mul(
    diffuse.mul(0.66).add(0.35),
  )
  const body = mix(
    vec3(0.003, 0.027, 0.044),
    vec3(0.009, 0.176, 0.167),
    transmission.add(coast.mul(0.54)),
  )
  const reflectedSky = mix(air.haze, air.top, smoothstep(0, 0.67, reflected.y))
  const glints = spec
    .pow(530)
    .mul(5)
    .add(spec.pow(60).mul(0.24))
    .mul(air.sunColor)
    .mul(reflection.g.mul(4).clamp(0.08, 1))
  const hull = uniform(new T.Vector2())
  const axis = uniform(new T.Vector2())
  const relative = p.sub(hull)
  const along = relative.dot(axis)
  const across = relative.dot(vec2(axis.y, axis.x.negate())).abs()
  const shadow = smoothstep(0.33, 1.22, vec2(across.div(6.1), along.div(13)).length())
  const deep = body.mul(air.ambient).mul(diffuse.add(0.65))
  const sea = mix(deep, mix(reflection, reflectedSky, 0.25), fresnel)
    .add(glints)
    .mul(shadow.mul(0.75).add(0.25))
  const breakup = chopA.b.mul(0.42).add(broad.b.mul(0.26)).add(chopB.b.mul(0.2)).add(ripple.b.mul(0.12))
  const bubbles = texture(chop, p.mul(0.19).add(broad.xy.mul(0.19)).sub(t.mul(0.019))).b
  const whitecap = ridge.sub(0.25).mul(1.7).add(breakup.sub(0.52).mul(1.2)).max(0).mul(swell)
  const churn = wake.value.mul(0.93).add(coast.mul(0.98)).add(whitecap)
  const foam = smoothstep(
    0.49,
    1.08,
    churn.add(breakup.sub(0.5).mul(3.52)).add(bubbles.sub(0.5).mul(0.98)),
  ).mul(churn.mul(2.8).clamp(0, 1))
  const froth = vec3(0.94, 1.13, 1.22)
    .mul(air.ambient)
    .mul(diffuse.mul(0.47).add(0.63))
    .mul(bubbles.mul(0.77).add(0.65))
  const water = mix(sea.add(vec3(0.047, 0.245, 0.23).mul(churn).mul(air.ambient)), froth, foam)
  const glow = relative.length().mul(0.15).negate().exp().mul(breakup).mul(0.65)
  const result = water
    .add(glow.mul(vec3(0.27, 0.09, 0.021)))
    .add(air.flash.mul(vec3(0.22, 0.36, 0.5)).mul(fresnel))
  mat.colorNode = mix(result, air.haze, air.fog.mul(d).negate().exp().oneMinus())
  return {
    mesh,
    update(b: Cutter) {
      origin.value.set(b.x, b.z)
      hull.value.set(b.x, b.z)
      axis.value.set(Math.sin(b.heading), -Math.cos(b.heading))
      wake.paint(b)
    },
  }
}
