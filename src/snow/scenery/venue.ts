import type { ArtStyle } from '../../shared/art.ts'
import { pigment } from './pigment.ts'
import { compact } from '../../shared/launch.ts'
import type { Sled } from '../physics.ts'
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
import { inPipe, lines, parkHeight, parkFence, parkLength } from '../park.ts'
import { random } from '../../shared/math.ts'
import { venueMaterial, stands } from './stands.ts'

function canvas(width: number, height: number) {
  const c = document.createElement('canvas')
  c.width = width
  c.height = height
  return c.getContext('2d')!
}

// Paint in course metres. The same world UVs run across both snow meshes.
export function courseDye() {
  const ctx = compact ? canvas(192, 2048) : canvas(384, 4096)
  ctx.fillStyle = 'black'
  ctx.fillRect(0, 0, 384, 4096)
  ctx.setTransform(
    ctx.canvas.width / 24,
    0,
    0,
    ctx.canvas.height / (parkLength * lines.length),
    ctx.canvas.width / 2,
    0,
  )
  ctx.fillStyle = ctx.strokeStyle = '#f00'
  ctx.lineJoin = 'round'
  ctx.lineCap = 'round'
  for (let i = 0; i < lines.length; i++) {
    for (const side of [-1, 1])
      for (let k = 0; k < 6; k++) ctx.fillRect(side * 9.6, i * parkLength + 3 + 12 * k, 0.13, 7.6)
    for (const { width, run, table, lip, landing } of lines[i]) {
      ctx.save()
      ctx.translate(0, parkLength * i + lip)
      ctx.fillRect(-width, -0.48, 2 * width, 0.52)
      ctx.fillRect(-width, -1, 2 * width, 0.13)
      ctx.fillRect(-width, table, 2 * width, 0.22)
      for (const side of [-1, 1]) {
        ctx.save()
        ctx.scale(side, 1)
        ctx.fillRect(width - 0.19, -run, 0.22, run + table)
        for (let k = 0; k < (landing - 2) / 3; k++)
          ctx.fillRect(width - 0.5, table + 2 + 3 * k, 0.54, 1.5)
        ctx.restore()
      }
      // A sprayed double peak below the lip, stretched up the approach
      // so the graphic reads at a grazing angle.
      ctx.translate(0, -run * 0.47)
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
  }
  // G and B hold opposing banks of old tracks. Draw a continuous line
  // across the texture seam, leaving each airborne stretch untouched.
  const rand = random(9031)
  const cycle = parkLength * lines.length
  ctx.globalCompositeOperation = 'lighter'
  const jumps = lines.flatMap((line, i) =>
    line.map(({ lip, table }) => ({ d: i * parkLength + lip, table })),
  )
  for (let i = 0; i < jumps.length; i++) {
    const { d, table } = jumps[i]
    const next = jumps[i + 1]?.d ?? cycle + jumps[0].d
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
          for (const shift of next > cycle ? [0, -cycle] : [0]) {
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
}

// Course textiles use a single atlas. Long rows cover the 6 m barrier
// panels, double-height rows wrap around the five pairs of feather flags.
function graphics() {
  const c = compact ? canvas(512, 1024) : canvas(1024, 2048)
  if (compact) c.scale(0.5, 0.5)
  const navy = '#091e37',
    white = '#f4fbff',
    orange = '#ff5015',
    ice = '#15b4db'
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
  panel(1, navy, orange, 'SUMMIT PARK')
  panel(2, orange, navy, 'WILDLINE')
  panel(3, '#054268', ice, 'BIG AIR')
  for (let i = 0; i < 5; i++)
    panel(5 + 2 * i, navy, i === 2 || i === 3 ? ice : orange, i === 4 ? 'BIG AIR' : 'SUMMIT', i + 1)
  c.clearRect(0, 512, 1024, 128)
  c.save()
  c.beginPath()
  c.rect(0, 512, 1024, 128)
  c.clip()
  c.strokeStyle = '#ff5012'
  c.lineWidth = 2
  c.beginPath()
  for (let x = -112; x < 1140; x += 15) {
    c.moveTo(x, 512)
    c.lineTo(x + 86, 640)
    c.moveTo(x, 512)
    c.lineTo(x - 86, 640)
  }
  c.stroke()
  c.fillStyle = orange
  for (const y of [512, 632]) c.fillRect(0, y, 1024, 8)
  c.restore()
  const tex = new T.CanvasTexture(c.canvas)
  tex.flipY = false
  tex.colorSpace = T.SRGBColorSpace
  tex.anisotropy = 4
  return tex
}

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
      pole(x, y - 0.25, -d, 2.07, 0.043, 0xfc4710)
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
    pole(x, y - 0.24, -d, 1.47, 0.154, 0xfd4612)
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
  return { fences, flag, build }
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
  const banners = graphics()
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

  // Four consecutive sections always contain each of the four layouts.
  // Recycle only the instance transforms when passing a streaming seam.
  function batch(geo: T.BufferGeometry, count: number) {
    const mesh = new T.InstancedMesh(geo, mat, count)
    mesh.frustumCulled = false
    mesh.castShadow = mesh.receiveShadow = true
    scene.add(mesh)
    return mesh
  }
  const rails = textileGeometry()
  for (const side of [-1, 1]) rails.fences(side)
  const fence = batch(rails.build(), lines.length)
  let number = 0
  const markers = lines.map((line, index) => {
    const flags = textileGeometry()
    for (const { width, lip, table } of line) {
      for (const side of [-1, 1]) {
        // Model in the correct section so footings sit on the split jump too.
        const d = index * parkLength + lip
        flags.flag(side, side * (width + 0.74), d, line.length === 2 ? 4.23 : 5.16, 5 + 2 * number)
        flags.flag(side, side * (width + 2.58), d + table + 4, 4.67, number === 4 ? 3 : 2)
      }
      number++
    }
    return batch(flags.build(), 1)
  })
  const matrix = new T.Matrix4()
  let first: number
  return (s: Sled) => {
    origin.value = -s.d
    wind.value = Math.tanh(air.flow.at(s.x, s.d, 5) * 0.16)
    const start = Math.floor((s.d - 16) / parkLength)
    arrangeStands(s)
    if (first === start) return
    first = start
    for (let i = 0; i < lines.length; i++) {
      const index = first + i
      const d = index * parkLength
      fence.setMatrixAt(i, matrix.makeTranslation(0, -0.315 * d, -d))
      const layout = ((index % lines.length) + lines.length) % lines.length
      const offset = d - layout * parkLength
      const marker = markers[layout]
      marker.visible = !inPipe
      marker.setMatrixAt(0, matrix.makeTranslation(0, -0.315 * offset, -offset))
      marker.instanceMatrix.needsUpdate = true
    }
    fence.instanceMatrix.needsUpdate = true
  }
}
