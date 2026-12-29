import * as T from 'three/webgpu'
import {
  attribute,
  cameraPosition,
  mix,
  normalWorld,
  normalize,
  positionWorld,
  positionLocal,
  sin,
  reflect,
  smoothstep,
  texture,
  uniform,
  vec2,
  vec3,
} from 'three/tsl'
import type { Atmosphere } from '../sea/sky.ts'
import { crest, hollow, line, profile, size } from './wave.ts'
import type { Surfer } from './physics.ts'
import { smooth, unit } from '../shared/math.ts'

export function lip(t: number, h: number, d: number) {
  const reach = 0.84 + 7.68 * h
  return {
    x: crest + (reach * (1 - Math.cos(2.72 * t))) / 1.912,
    y:
      (0.56 + h * 1.49) * Math.sin(3 * t) -
      (0.19 + 4.95 * h) * t ** 4 +
      0.084 * t * Math.sin(3.4 * d),
  }
}

// The rendered wake stays where the rail cut the surface. One row per
// ten centimetres, storing the footprint and the strength of the turn.
function foamTrack() {
  const width = 256,
    rows = 320
  const data = new Uint8Array(width * rows)
  const map = new T.DataTexture(data, width, rows, T.RedFormat)
  map.magFilter = map.minFilter = T.LinearFilter
  map.wrapT = T.RepeatWrapping
  let previous = -1,
    previousX = -3.1
  function stamp(s: Surfer) {
    const row = Math.floor(s.d * 10)
    if (row < previous || (row === 0 && s.time === 0)) {
      data.fill(0)
      previous = -1
    }
    if (row === previous) return
    for (let r = previous + 1; r <= row; r++) {
      const x = previousX + ((s.x - previousX) * (r - previous)) / (row - previous)
      const start = (r % rows) * width
      data.fill(0, start, start + width)
      if (!s.ground) continue
      const intensity = Math.min(1, 0.45 + Math.abs(s.edge) * 0.23 + s.compression + s.skid * 0.25)
      const radius = 2.2 + intensity * 3.2
      const center = Math.round((x + 14) * 8)
      for (
        let i = Math.max(0, Math.floor(center - radius));
        i <= Math.min(width - 1, center + radius);
        i++
      )
        data[start + i] = 255 * intensity * smooth(1 - Math.abs(i - center) / radius)
    }
    previous = row
    previousX = s.x
    map.needsUpdate = true
  }
  return { stamp, map }
}

export function breaker(
  scene: T.Scene,
  air: Atmosphere,
  chop: T.Texture,
  small: boolean,
  poly: boolean,
) {
  const track = foamTrack()
  const board = uniform(new T.Vector3())
  const clock = uniform(0)
  const mat = new T.MeshBasicNodeMaterial({ side: T.DoubleSide })
  const field = attribute('reef', 'vec4')
  const u = field.x,
    curl = field.y,
    tube = field.z,
    height = field.w
  // Fray the falling edge with travelling corrugations. Keep the
  // contact surface fixed to the board's buoyancy samples.
  const phase = positionLocal.z.mul(3.74).add(clock.mul(2.94))
  const lipWeight = curl.pow(4)
  mat.positionNode = positionLocal.add(
    vec3(
      sin(phase).mul(lipWeight).mul(0.12),
      sin(phase.mul(1.57))
        .mul(0.18)
        .add(sin(phase.mul(2.34)).mul(0.12))
        .mul(lipWeight),
      0,
    ),
  )
  const p = positionWorld
  const face = smoothstep(0.04, 0.85, height)
  const along = p.z.add(clock.mul(0.65))
  const flow = vec2(u.sub(p.y.mul(0.53)).add(curl.mul(10)).add(clock.mul(2.6)), along)
  const eddy = texture(chop, flow.mul(vec2(0.032, 0.021)))
  const streak = texture(chop, flow.mul(vec2(0.065, 0.21)).add(eddy.rg.mul(0.087)))
  const ripple = texture(chop, p.xz.mul(0.29).sub(clock.mul(0.11)))
  const flecks = texture(chop, flow.mul(0.81).add(streak.gr.mul(0.11)))
  const eye = normalize(cameraPosition.sub(p))
  const normal = normalWorld
  const perturbed = eddy.rg
    .sub(0.5)
    .mul(0.22)
    .add(streak.rg.sub(0.5).mul(0.25))
    .add(ripple.rg.sub(0.5).mul(0.23))
  const n = normalize(
    normal.add(vec3(perturbed.x, perturbed.y.mul(face), perturbed.y).mul(poly ? 0.24 : 1)),
  )
  const reflected = reflect(eye.negate(), n)
  const light = reflected.dot(air.sun).max(0)
  const glint = light.pow(280).mul(4).add(light.pow(36).mul(0.19)).mul(air.sunColor)
  const fresnel = n.dot(eye).abs().clamp(0, 1).oneMinus().pow(3.5).mul(0.51).add(0.036)
  const sky = air.reflectedSky(reflected).mul(vec3(0.51, 0.72, 0.95))
  const depth = mix(vec3(0.002, 0.096, 0.164), vec3(0.011, 0.067, 0.122), smoothstep(5, 96, u))
  const through = smoothstep(
    0.1,
    1.12,
    height.add(eddy.b.sub(0.5).mul(0.21)).add(streak.b.sub(0.5).mul(0.13)),
  )
  const reef = mix(depth, vec3(0.008, 0.41, 0.34), through)
  const brightness = air.ambient.rgb.mul(0.75).add(air.sunColor.rgb.mul(0.68)).add(0.044)
  const covered = tube.mul(smoothstep(-0.4, 5.8, u.negate())).mul(curl.oneMinus())
  const wet = reef.mul(brightness).mul(covered.mul(0.54).oneMinus())
  const backlit = through
    .mul(curl.add(0.25))
    .mul(air.sunColor)
    .mul(vec3(0.021, 0.3, 0.26))
  const color = mix(wet.add(backlit), sky, fresnel).add(glint.mul(0.56))
  const trail = p.z.sub(board.z)
  const jitter = eddy.rg.sub(0.5).add(streak.rg.sub(0.5)).mul(trail.clamp(0, 14).mul(0.24))
  const uv = vec2(p.x.add(14), p.z.negate()).add(jitter).div(32)
  const spread = vec2(trail.clamp(0, 20).mul(0.0038), 0)
  const wash = texture(track.map, uv)
    .r.add(texture(track.map, uv.add(spread)).r)
    .add(texture(track.map, uv.sub(spread)).r)
    .mul(smoothstep(-0.25, 0.45, trail))
    .mul(smoothstep(0.4, 11, trail).oneMinus())
  const froth = eddy.b
    .mul(0.32)
    .add(streak.b.mul(0.38))
    .add(ripple.b.mul(0.18))
    .add(flecks.b.mul(0.12))
  const white = wash
    .mul(0.67)
    .mul(eddy.b.add(0.33))
    .add(smoothstep(0.68, 1, curl).mul(1.09))
    .add(smoothstep(5.7, 8, u.negate()).mul(curl.oneMinus()).mul(0.53))
    .add(
      smoothstep(0, 3, u)
        .mul(smoothstep(5, 12, u).oneMinus())
        .mul(0.35),
    )
    .add(smoothstep(25, 65, u).mul(0.33))
  const bubbles = white.add(froth.sub(0.53).mul(2.15)).add(curl.mul(streak.b.sub(0.52)).mul(1.72))
  // Let the player and camera pass through the sheet of spray without
  // putting an opaque curtain between them, including the overhead view.
  const close = smoothstep(0.28, 0.8, curl).mul(smoothstep(-3.8, 0.3, trail))
  const gap = p.xz.sub(board.xz).length()
  const obscures = close.mul(
    smoothstep(1.7, 5.6, gap)
      .oneMinus()
      .max(smoothstep(0, 4, trail)),
  )
  mat.maskNode = obscures
    .lessThan(froth.mul(0.7).add(0.1))
    .and(curl.lessThan(froth.mul(0.09).add(0.947)))
  const film = smoothstep(0.44, 0.89, bubbles)
    .add(smoothstep(0.18, 0.8, bubbles).mul(0.27))
    .clamp(0, 1)
  const milk = brightness.mul(vec3(0.7, 0.9, 1)).mul(froth.add(0.56))
  const shade = smoothstep(0.2, 1.1, p.xz.sub(board.xz).div(vec2(0.55, 1.21)).length())
    .mul(0.65)
    .add(0.35)
  mat.colorNode = mix(color, milk, film).mul(
    mix(shade, 1, smoothstep(0.3, 1.45, board.y.sub(p.y).abs())),
  )

  // Recycle strips well outside the camera. Adjacent edges use identical
  // analytic samples and normals so detail never swims under the board.
  const columns: number[] = []
  for (let i = 10; i >= 1; i--) columns.push(crest - 0.44 * i ** 2)
  const count = small ? 52 : 80
  for (let i = 0; i <= count; i++) columns.push(crest + (22 * i) / count)
  for (let i = 1; i <= 28; i++) columns.push(14.4 + 0.4 * i ** 2)
  const steps = small ? 19 : 30
  const stride = columns.length + steps + 1
  const rows = small ? 92 : 132
  const length = 42
  const tris: number[] = []
  for (let r = 0; r < rows; r++) {
    for (let c = 1; c < stride; c++) {
      if (c === columns.length) continue
      const i = r * stride + c - 1
      tris.push(i, i + 1, i + stride, i + 1, i + stride + 1, i + stride)
    }
  }
  const index = new T.Uint16BufferAttribute(tris, 1)
  function strip() {
    const geo = new T.BufferGeometry()
    const point = new T.BufferAttribute(new Float32Array((rows + 1) * stride * 3), 3)
    const meta = new T.BufferAttribute(new Float32Array((rows + 1) * stride * 4), 4)
    geo.setAttribute('position', point)
    geo.setAttribute('reef', meta)
    geo.setIndex(index)
    const mesh = new T.Mesh(geo, mat)
    scene.add(mesh)
    let start = NaN
    return (at: number) => {
      if (start === at) return
      start = at
      for (let r = 0; r <= rows; r++) {
        const d = at + (length * r) / rows
        const x = line(d),
          h = hollow(d),
          rise = size(d)
        let i = r * stride
        for (const u of columns) {
          const y = profile(u, d, rise)
          point.setXYZ(i, x + u, y, -d)
          meta.setXYZW(i++, u, 0, h, unit(y / rise))
        }
        const base = profile(crest, d, rise)
        for (let j = 0; j <= steps; j++) {
          const t = j / steps,
            q = lip(t, h, d)
          point.setXYZ(i, x + q.x, base + q.y, -d)
          meta.setXYZW(i++, q.x, t, h, 1)
        }
      }
      point.needsUpdate = meta.needsUpdate = true
      geo.computeVertexNormals()
      geo.computeBoundingSphere()
    }
  }
  const strips = Array.from({ length: small ? 7 : 10 }, strip)
  return (s: Surfer, time: number) => {
    const first = Math.floor(s.d / length) - 1
    for (let i = 0; i < strips.length; i++) {
      const sector = first + i
      strips[(sector + strips.length) % strips.length](sector * length)
    }
    board.value.set(s.x, s.y, -s.d)
    clock.value = time
    track.stamp(s)
  }
}
