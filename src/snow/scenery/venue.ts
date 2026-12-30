import { venueBatch, type ParkView } from './venueBatch.ts'
import { staticTexture } from '../rendering/staticTexture.ts'
import type { ArtStyle } from '../../shared/art.ts'
import { pigment } from './pigment.ts'
import { compact, mobile } from '../../game/launch.ts'
import type { Sled } from '../physics/sled.ts'
import type { Air } from '../atmosphere/weather.ts'
import * as T from 'three/webgpu'
import {
  uniform,
  attribute,
  positionLocal,
  texture,
  uv,
  vec3,
  sin,
  normalFlat,
  vec2,
} from 'three/tsl'
import {
  jumps,
  boardX,
  parkBoards,
  landingWidth,
  parkCycle,
  parkHeight,
  parkFence,
  parkLength,
} from '../terrain/park.ts'
import { random } from '../../shared/math.ts'
import { venueMaterial, stands } from './stands.ts'

function canvas(width: number, height: number) {
  const c = document.createElement('canvas')
  c.width = width
  c.height = height
  return c.getContext('2d')!
}

// Paint in course metres. The same world UVs run across both snow meshes.
export const courseDye = staticTexture(() => {
  const ctx = compact ? canvas(192, 2048) : canvas(384, 4096)
  ctx.fillStyle = 'black'
  ctx.fillRect(0, 0, 384, 4096)
  ctx.setTransform(
    ctx.canvas.width / 24,
    0,
    0,
    ctx.canvas.height / parkCycle,
    ctx.canvas.width / 2,
    0,
  )
  ctx.fillStyle = ctx.strokeStyle = '#f00'
  ctx.lineJoin = 'round'
  ctx.lineCap = 'round'
  for (let at = 0; at < parkCycle; at += 12)
    for (const side of [-1, 1]) ctx.fillRect(side * 9.6, at + 3, 0.16, 7.6)
  // Spray the same tape at the lip and on the wide shoulders of the
  // landing. Each long stroke down the side is ten metres from the last.
  for (const { width, run, table, lip, landing, wing } of jumps) {
    ctx.save()
    ctx.translate(0, lip)
    ctx.fillRect(-width, -0.58, 2 * width, 0.62)
    ctx.fillRect(-width, -1.24, 2 * width, 0.17)
    ctx.fillRect(-landingWidth, table, 2 * landingWidth, 0.32)
    for (const side of [-1, 1]) {
      ctx.save()
      ctx.scale(side, 1)
      ctx.fillRect(width - 0.19, -run, 0.25, run)
      ctx.lineWidth = 0.21
      ctx.beginPath()
      ctx.moveTo(width - 0.08, 0)
      ctx.bezierCurveTo(width - 0.08, table / 2, landingWidth, table / 2, landingWidth, table)
      ctx.stroke()
      for (let d = table + 2; d < table + landing - 4; d += 4)
        ctx.fillRect(landingWidth - 0.18, d, 0.27, 2.3)
      ctx.font = '900 2.35px sans-serif'
      ctx.textAlign = 'center'
      for (let d = 20; d < table + landing - 3; d += 10) {
        if (d < table + 2) continue
        ctx.fillRect(landingWidth - 2, d, 2, 0.36)
        ctx.save()
        ctx.translate(landingWidth - 1.22, d + 0.76)
        ctx.scale(side * 0.67, -1.32)
        ctx.fillText(String(d), 0, 0)
        ctx.restore()
      }
      // Shrinking intervals lead into the lip. Only paint in the
      // approach so nothing reads like an obstacle on the ramp.
      for (const distance of [2, 5, 9, 14]) {
        ctx.fillRect(width - 1.8, -run - distance, 1.65, 0.39)
      }
      ctx.restore()
    }
    if (wing) {
      ctx.fillRect(3.4, -run + 1, 0.18, run - 2.2)
      for (let v = -run + 2; v < -1.45; v += 2) ctx.fillRect(3.4, v, 0.72, 0.29)
    }
    // Double summit stencil, stretched up the transition.
    ctx.translate(wing ? -1.25 : 0, -run * 0.47)
    ctx.scale(width / 5.4, run / 12)
    ctx.lineWidth = 0.39
    for (const [x, span, h] of [
      [-0.5, 1.38, 2.92],
      [0.91, 1.04, 2.07],
    ]) {
      ctx.beginPath()
      ctx.moveTo(x - span, -1.42)
      ctx.lineTo(x, h - 1.42)
      ctx.lineTo(x + span, -1.42)
      ctx.stroke()
    }
    ctx.restore()
  }
  // G and B hold opposing banks of old tracks. Draw a continuous line
  // across the texture seam, leaving each airborne stretch untouched.
  const rand = random(9031)
  for (let i = 0; i < jumps.length; i++) {
    const { lip: d, table } = jumps[i]
    const next = jumps[i + 1]?.lip ?? parkCycle + jumps[0].lip
    for (let j = 0; j < 12; j++) {
      const a = d + table + rand() * 7 + 1
      const x = (rand() - 0.5) * 7
      const end = (rand() - 0.5) * 6
      const carve = (rand() - 0.5) * 15
      ctx.lineWidth = j < 8 ? 0.071 : 0.145
      ctx.globalAlpha = 0.39 + rand() * 0.47
      for (const ski of j < 8 ? [-0.17, 0.17] : [0]) {
        for (const side of [-1, 1]) {
          const offset = ski + side * ctx.lineWidth * 0.51
          ctx.strokeStyle = side > 0 ? '#0f0' : '#00f'
          ctx.beginPath()
          for (const shift of next > parkCycle ? [0, -parkCycle] : [0]) {
            ctx.moveTo(x + offset, a + shift)
            ctx.bezierCurveTo(
              x + carve + offset,
              a + shift + (next - a) * 0.32,
              end + offset,
              next + shift - (next - a) * 0.37,
              end + offset,
              next + shift,
            )
          }
          ctx.stroke()
        }
      }
    }
  }
  const dye = new T.CanvasTexture(ctx.canvas)
  dye.flipY = false
  dye.wrapT = T.RepeatWrapping
  dye.anisotropy = 4
  return dye
})

// Course textiles use a single atlas. Long rows cover the 6 m barrier
// panels, double-height rows wrap around the five pairs of feather flags.
const graphics = staticTexture(() => {
  const c = compact ? canvas(512, 1024) : canvas(1024, 2048)
  if (compact) c.scale(0.5, 0.5)
  const navy = '#091e37',
    white = '#f4fbff',
    cobalt = '#1260be',
    ice = '#6ee2ff'
  c.fillStyle = white
  c.fillRect(0, 0, 1024, 2048)
  function stripe(
    x: number,
    y: number,
    width: number,
    height: number,
    slant: number,
    colour: string,
  ) {
    c.beginPath()
    c.moveTo(x, y)
    c.lineTo(x + width, y)
    c.lineTo(x + width - slant, y + height)
    c.lineTo(x - slant, y + height)
    c.closePath()
    c.fillStyle = colour
    c.fill()
  }
  function panel(row: number, bg: string, accent: string, title: string, number = 0) {
    c.save()
    c.translate(0, 128 * row)
    const h = number ? 256 : 128
    c.beginPath()
    c.rect(0, 0, 1024, h)
    c.clip()
    c.fillStyle = bg
    c.fillRect(0, 0, 1024, h)
    for (let i = 0; i < 15; i++) stripe(50 + i * 75, 0, 36, h, 120, '#ffffff0b')
    for (let i = 0; i < 3; i++) stripe(i * 48, 0, 34, h, 65, accent)
    if (number) {
      stripe(116, 0, 267, h, 88, accent)
      c.fillStyle = white
      c.font = 'italic 900 184px Barlow, sans-serif'
      c.fillText('0' + number, 94, 190, 205)
      c.font = 'italic 900 119px Barlow, sans-serif'
      c.fillText(title, 396, 169, 505)
      stripe(942, 0, 90, h, 96, accent)
    } else {
      for (let i = 0; i < 3; i++) stripe(934 + i * 48, 0, 34, h, 65, accent)
      c.fillStyle = white
      c.textAlign = 'center'
      c.font = 'italic 900 105px Barlow, sans-serif'
      c.fillText(title, 510, 100, 654)
    }
    // Hem tapes, stitching and eyelets.
    for (const y of [8, h - 8]) {
      c.fillStyle = '#0006'
      c.fillRect(0, y - 4, 1024, 8)
      c.fillStyle = '#fff9'
      for (let i = 0; i < 1024; i += 8) c.fillRect(i, y, 5, 1)
      for (let i = 14; i < 1024; i += 142) {
        c.beginPath()
        c.arc(i, y, 4, 0, Math.PI * 2)
        c.fill()
        c.strokeStyle = navy
        c.lineWidth = 2
        c.stroke()
      }
    }
    c.restore()
  }
  panel(1, navy, ice, 'SUMMIT PARK')
  panel(2, cobalt, ice, 'SNOWSHIFT')
  panel(3, '#075473', ice, 'BIG AIR')
  jumps.forEach(({ name, boards, wing }, i) => {
    const big = boards.length === 2
    panel(5 + 2 * i, big ? cobalt : navy, wing ? cobalt : ice, name, i + 1)
  })
  c.clearRect(0, 512, 1024, 128)
  c.save()
  c.beginPath()
  c.rect(0, 512, 1024, 128)
  c.clip()
  c.strokeStyle = cobalt
  c.lineWidth = 2
  c.beginPath()
  for (let x = -112; x < 1140; x += 15) {
    c.moveTo(x, 512)
    c.lineTo(x + 86, 640)
    c.moveTo(x, 512)
    c.lineTo(x - 86, 640)
  }
  c.stroke()
  c.fillStyle = navy
  for (const y of [512, 632]) c.fillRect(0, y, 1024, 8)
  c.restore()
  const tex = new T.CanvasTexture(c.canvas)
  tex.flipY = false
  tex.colorSpace = T.SRGBColorSpace
  tex.anisotropy = 4
  return tex
})

function textileGeometry() {
  const positions: number[] = [],
    colors: number[] = [],
    coords: number[] = [],
    motion: number[] = [],
    indices: number[] = []
  function vertex(p: number[], color: T.Color, u = 0, v = 0, wave = 0, bow = 0) {
    positions.push(...p)
    colors.push(color.r, color.g, color.b)
    coords.push(0.005 + 0.99 * u, (v + 0.024) / 16)
    motion.push(wave, bow)
  }
  function cell(a: number, b: number, c: number, d: number) {
    indices.push(a, b, d, b, c, d)
  }
  function pole(x: number, y: number, z: number, h: number, radius: number, hex: number) {
    const color = new T.Color(hex)
    const base = positions.length / 3
    for (let i = 0; i < 8; i++) {
      const angle = (i * Math.PI) / 4
      const dx = radius * Math.cos(angle),
        dz = radius * Math.sin(angle)
      vertex([x + dx, y, z + dz], color)
      vertex([x + dx, y + h, z + dz], color)
      const a = base + 2 * i,
        b = base + 2 * ((i + 1) % 8)
      cell(a, a + 1, b + 1, b)
    }
    for (let i = 1; i <= 6; i++) indices.push(base + 1, base + 2 * i + 3, base + 2 * i + 1)
  }
  function cloth(cols: number, rows: number, point: (u: number, v: number) => void) {
    const base = positions.length / 3
    for (let i = 0; i <= cols; i++)
      for (let j = 0; j <= rows; j++) {
        point(i / cols, j / rows)
        if (i && j) {
          const a = base + i * (rows + 1) + j
          cell(a - rows - 2, a - 1, a, a - rows - 1)
        }
      }
  }
  function fences(side: number) {
    const x = side * parkFence
    for (let i = 0; i < 12; i++) {
      const d = i * 6,
        y = parkHeight(x, d)
      pole(x, y - 0.25, -d, 2.07, 0.043, 0x145ea4)
      pole(x, y + 1.65, -d, 0.19, 0.054, 0x19283a)
      const row = [1, 2, 4, 4, 3, 4][i % 6]
      const net = row === 4
      cloth(12, 4, (u, v) => {
        const t = side > 0 ? 1 - u : u
        const along = d + t * 6
        const sag = 4 * t * (1 - t)
        const fold = Math.sin(t * 17 + i + v * 2.5)
        const dx = sag * ((net ? 0.16 : 0.055) + fold * 0.029)
        const top = parkHeight(x, along) + 1.63 - sag * (net ? 0.21 : 0.078)
        const shade = 1 + 0.08 * fold - 0.16 * v * v
        vertex(
          [x - side * (0.047 + dx), top - v * 1.38, -along],
          new T.Color(shade, shade, shade),
          u,
          row + v * 0.95,
          sag * (net ? 0.067 : 0.023),
        )
      })
    }
  }
  function flag(side: number, x: number, d: number, h: number, row: number) {
    const y = parkHeight(x, d)
    pole(x, y - 0.32, -d, 1.86, 0.047, 0x162632)
    pole(x, y - 0.24, -d, 1.47, 0.154, 0x1559a4)
    for (const z of [0.61, 1.1]) pole(x, y + z, -d, 0.074, 0.162, 0x202a3a)
    const full = row >= 5
    const width = full ? 1.22 : 0.98
    cloth(8, 22, (s, t) => {
      const r = side > 0 ? s : 1 - s
      const roll = Math.sin(r * 11 + t * 4.7 + d)
      const w = width * (r * (1 - 0.37 * t ** 9) + 0.36 * t ** 7)
      const v = 1.14 + (h - 1.14) * t - 0.48 * r * t ** 9 + 0.15 * r * (1 - t) ** 6
      const shade = 0.99 + 0.076 * roll - (r < 0.05 ? 0.41 : 0)
      vertex(
        [x + side * w, y + v, -d + 0.27 * w + 0.064 * r * roll],
        new T.Color(shade, shade, shade),
        t,
        row + s * (full ? 1.95 : 0.95),
        r * 0.159,
        t * t,
      )
    })
  }
  function distancePosts(side: number, lip: number, table: number, landing: number) {
    const x = side * (landingWidth + 0.17)
    for (let mark = 20; mark < table + landing - 3; mark += 10) {
      if (mark < table + 2) continue
      const d = lip + mark
      const y = parkHeight(x, d)
      pole(x, y - 0.24, -d, 1.45, 0.065, 0x1364ca)
      pole(x, y + 0.86, -d, 0.19, 0.073, 0x132748)
      pole(x, y + 1.05, -d, 0.1, 0.073, 0xfff9ea)
    }
  }
  // Lightweight steel truss and backlit course board outside the safety
  // net. Reuse the numbered atlas and the flags' material and draw call.
  function display(side: number, d: number, row: number, big: boolean) {
    const center = side * boardX
    const span = big ? 9 : 7.2
    const w = span / 2
    const h = span / 4
    const base = parkHeight(center, d)
    const y = base + (big ? 6.45 : 4.7)
    const ink = new T.Color(0x0d1e30)
    const frame = new T.Color(0x455468)
    const point = (u: number, v: number, t = 0) => [
      center + 0.52 * u - 0.854 * side * t,
      y + v,
      -d + 0.854 * side * u + 0.52 * t,
    ]
    function panel(
      left: number,
      right: number,
      low: number,
      high: number,
      depth: number,
      color: T.Color,
      textured = false,
    ) {
      cloth(1, 1, (u, v) =>
        vertex(
          point(left + u * (right - left), high - v * (high - low), depth),
          color,
          textured ? u : 0,
          textured ? row + 1.95 * v : 0,
        ),
      )
    }
    for (const k of [-1, 1]) {
      const offset = w * 0.69 * k
      for (const leg of [-0.29, 0.29]) {
        const [px, , pz] = point(offset + leg, 0)
        const floor = parkHeight(px, -pz)
        pole(px, floor - 0.26, pz, y - floor + 0.31, 0.097, 0x243342)
      }
      const [px, , pz] = point(offset, 0)
      const floor = parkHeight(px, -pz) - y
      for (let i = 0; i < 12 && floor + i * 0.67 < 0; i++) {
        const s = i % 2 ? 1 : -1
        cloth(1, 1, (u, v) =>
          vertex(point(offset + (0.3 - u * 0.6) * s, floor + (i + u) * 0.67 + v * 0.113), frame),
        )
      }
    }
    const slab = [
      [-w - 0.18, -0.2],
      [w + 0.18, -0.2],
      [w + 0.18, h + 0.2],
      [-w - 0.18, h + 0.2],
    ]
    for (let i = 0; i < 4; i++) {
      const [a, b] = slab[i],
        [c, e] = slab[(i + 1) % 4]
      cloth(1, 1, (u, v) =>
        vertex(point(a + (c - a) * u, b + (e - b) * u, -0.26 + v * 0.61), frame),
      )
    }
    panel(-w - 0.18, w + 0.18, -0.2, h + 0.2, -0.26, ink)
    panel(-w - 0.18, w + 0.18, -0.2, h + 0.2, 0.35, ink)
    panel(-w, w, 0, h, 0.365, new T.Color(1.58, 1.58, 1.58), true)
    panel(-w, w, h + 0.085, h + 0.145, 0.36, new T.Color(0.29, 2.65, 4.2))
  }
  function build() {
    const geo = new T.BufferGeometry()
    for (const [key, data, n] of [
      ['position', positions, 3],
      ['tint', colors, 3],
      ['uv', coords, 2],
      ['clothMotion', motion, 2],
    ] as const)
      geo.setAttribute(key, new T.Float32BufferAttribute(data, n))
    geo.setIndex(indices)
    geo.computeVertexNormals()
    return geo
  }
  return { fences, flag, distancePosts, display, build }
}

// Immutable course geometry is identical in every art style. Each renderer
// owns its instance buffers and materials, including its live wind uniforms.
let textiles: ReturnType<typeof buildTextiles> | undefined
function buildTextiles() {
  const rails = textileGeometry()
  for (const side of [-1, 1]) rails.fences(side)
  const fence = rails.build()
  const markers = jumps.map(({ width, lip, table, landing }, index) => {
    const flags = textileGeometry()
    for (const side of [-1, 1]) {
      flags.flag(side, side * (width + 0.36), lip, 4.8 + index * 0.37, 5 + 2 * index)
      flags.flag(side, side * (landingWidth + 0.52), lip + table, 3.55, index === 4 ? 3 : 2)
      flags.distancePosts(side, lip, table, landing)
    }
    const row = 5 + 2 * index
    for (const sign of parkBoards)
      if (sign.row === row) flags.display(sign.side, sign.d, row, sign.big)
    return flags.build()
  })
  return { fence, markers }
}

export function venue(
  scene: T.Object3D,
  air: Air,
  models: T.Object3D,
  environment: T.Texture,
  detail: T.Texture,
  style: ArtStyle,
) {
  const origin = uniform(0)
  const wind = uniform(0)
  const arrangeStands = stands(scene, air, origin, models, environment, style, detail)
  const mat = venueMaterial(air, origin, { side: T.DoubleSide, alphaTest: 0.25, roughness: 0.82 })
  const banners = graphics(mobile && style !== 'pixel')
  if (style === 'pixel') banners.magFilter = T.NearestFilter
  const print = texture(banners, uv())
  const thread = texture(detail, uv().mul(vec2(4, 11))).r
  const ink = print.rgb.mul(attribute('tint', 'vec3'))
  const color =
    style === 'original' ? ink.mul(thread.mul(0.22).add(0.89)) : pigment(style, detail, ink)
  mat.colorNode = color
  mat.opacityNode = print.a
  mat.emissiveNode = color.mul(air.night.mul(0.25).add(0.09))
  const motion = attribute('clothMotion', 'vec2')
  const phase = positionLocal.y.mul(3.3).add(positionLocal.x.mul(4)).add(positionLocal.z.mul(0.86))
  const flutter = sin(phase.add(air.clock.mul(7.8))).add(
    sin(phase.mul(1.68).sub(air.clock.mul(10.7))).mul(0.38),
  )
  const wave = flutter.mul(motion.x).mul(wind.abs())
  mat.positionNode = positionLocal.add(vec3(wind.mul(motion.y).mul(0.32), wave.mul(0.16), wave))
  mat.normalNode = normalFlat
  mat.maskShadowNode = (mat.maskShadowNode as T.Node<'bool'>).and(print.a.greaterThan(0.25))

  const shapes = (textiles ??= buildTextiles())
  const strips = 5
  const fence = venueBatch(scene, shapes.fence, mat, strips)
  const markers = shapes.markers.map((geometry) => venueBatch(scene, geometry, mat, 1))
  const matrix = new T.Matrix4()
  let first: number
  function layout(first: number) {
    for (let i = 0; i < strips; i++) {
      const d = (first + i) * parkLength
      fence.set(i, matrix.makeTranslation(0, -0.315 * d, -d))
    }
    for (const [i, marker] of markers.entries()) {
      const jump = jumps[i]
      const end = jump.lip + jump.table + jump.landing
      const offset = parkCycle * Math.ceil((first * parkLength - end) / parkCycle)
      marker.set(0, matrix.makeTranslation(0, -0.315 * offset, -offset))
    }
  }
  return (s: Sled, view: ParkView) => {
    origin.value = -s.d
    wind.value = Math.tanh(air.flow.at(s.x, s.d, 5) * 0.16)
    const start = Math.floor((s.d - 20) / parkLength)
    arrangeStands(s, view)
    if (first !== start) {
      first = start
      layout(start)
    }
    fence.update(strips, s.d, view)
    for (const marker of markers) marker.update(1, s.d, view)
  }
}
