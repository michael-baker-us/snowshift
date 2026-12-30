import type { ArtStyle } from '../../shared/art.ts'
import { pigment } from './pigment.ts'
import * as T from 'three/webgpu'
import { attribute, positionLocal, sin, vec3, mix, texture, uv, vec2 } from 'three/tsl'
import { markerWeather } from '../wayfinding/markerWeather.ts'
import { timberFace, fastener } from '../wayfinding/finish.ts'
import { arrow } from '../wayfinding/arrow.ts'
import type { Air } from '../atmosphere/weather.ts'
import { mountain } from '../terrain/park.ts'
import { center, height } from '../terrain/heightfield.ts'
import {
  junctions,
  routes,
  trailNames,
  valleyLength,
  type OpenMountain,
} from '../terrain/trails.ts'

// Keep the run grades and symbols legible in each palette.
const paints: Record<ArtStyle, [string, string, string, string]> = {
  original: ['#007954', '#006bbb', '#111723', '#ffffff'],
  painterly: ['#007b61', '#1552ac', '#231c45', '#fff4d4'],
  miniature: ['#17634f', '#244679', '#362731', '#fff0d1'],
  pixel: ['#007a58', '#263db8', '#1f133f', '#fffaed'],
  poly: ['#00816b', '#304fc5', '#261c49', '#fff7dd'],
}
// One row per trail and direction, with solid swatches for the wands.
// Never wrap the sign text around a pole or onto its back.
const timber = 15,
  rim = 16,
  snow = 17,
  reflector = 18,
  grade = 19
function panels(id: OpenMountain, style: ArtStyle) {
  const [easy, intermediate, expert, ink] = paints[style]
  const canvas = document.createElement('canvas')
  canvas.width = 512
  canvas.height = 2048
  const g = canvas.getContext('2d')!
  for (let i = 0; i < 5; i++)
    for (const turn of [-1, 0, 1]) {
      g.save()
      g.translate(0, (3 * i + turn + 1) * 128)
      timberFace(g, 512, 128)
      g.fillStyle = i < 2 ? easy : i < 4 ? intermediate : expert
      g.fillRect(4, 4, 90, 117)
      g.fillStyle = g.strokeStyle = ink
      fastener(g, 105, 15)
      fastener(g, 105, 110)
      g.fillStyle = ink
      g.font = style === 'pixel' ? 'bold 54px monospace' : 'italic 900 54px Barlow, sans-serif'
      g.textBaseline = 'middle'
      g.fillText(trailNames[id][i].toUpperCase(), 111, 64, 299)
      g.beginPath()
      if (i < 2) g.arc(51, 64, 21, 0, Math.PI * 2)
      else if (i < 4) g.rect(31, 44, 40, 40)
      else {
        g.moveTo(51, 33)
        g.lineTo(74, 64)
        g.lineTo(51, 95)
        g.lineTo(28, 64)
      }
      g.fill()
      arrow(g, 460, 64, turn)
      g.restore()
    }
  for (const [i, color] of [
    '#643e29',
    '#132637',
    '#edfaff',
    '#ffedae',
    easy,
    intermediate,
    expert,
  ].entries()) {
    g.fillStyle = color
    g.fillRect(i * 64, 1920, 64, 128)
  }
  const map = new T.CanvasTexture(canvas)
  map.colorSpace = T.SRGBColorSpace
  if (style === 'pixel') map.magFilter = T.NearestFilter
  return map
}

// Keep one short set of instanced posts ahead. Place the markers outside
// the groomed corridor and omit duplicates at merges and traverses.
export function wayfinding(
  scene: T.Scene,
  air: Air,
  id: OpenMountain,
  style: ArtStyle,
  detail: T.Texture,
) {
  const geometry = new T.BoxGeometry()
  // The front face is +Z. Sample plain wood on the sides and back.
  const normal = geometry.getAttribute('normal'),
    coords = geometry.getAttribute('uv')
  for (let i = 0; i < normal.count; i++) if (normal.getZ(i) < 0.5) coords.setXY(i, 0.814, 0.52)
  const panel = new T.InstancedBufferAttribute(new Float32Array(512), 1)
  geometry.setAttribute('panel', panel)
  const wand = new T.InstancedBufferAttribute(new Float32Array(2 * panel.count), 2)
  geometry.setAttribute('wand', wand)
  const sheet = panels(id, style)
  const index = attribute('panel', 'float')
  const printed = index.lessThan(timber)
  const color = texture(
    sheet,
    printed.select(
      vec2(
        uv().x.mul(0.985).add(0.0075),
        uv().y.mul(0.96).add(0.02).add(index.negate().add(15)).div(16),
      ),
      vec2(index.sub(timber).add(0.5).div(8), 0.03125),
    ),
  ).rgb
  const paint = new T.MeshStandardNodeMaterial({ roughness: 0.84 })
  const { gust, update } = markerWeather(paint, air, 158, 200)
  // The tape and reflector share their stem's anchored pivot. Timber
  // signposts stay rigid even at the highest wind setting.
  const pivot = attribute('wand', 'vec2')
  const pulse = sin(air.clock.mul(1.86).add(positionLocal.z).add(positionLocal.x))
    .mul(0.14)
    .add(0.87)
  const sway = positionLocal.y.sub(pivot.x).max(0).mul(pivot.y).mul(gust).mul(pulse)
  paint.positionNode = positionLocal.add(vec3(sway, 0, 0))
  paint.colorNode = pigment(style, detail, color)
  paint.emissiveNode = color
    .mul(mix(0.082, 0.33, air.night))
    .add(
      color.mul(index.equal(reflector).select(air.lampStrength.mul(id === 'aurora' ? 3 : 0.68), 0)),
    )
  const posts = new T.InstancedMesh(geometry, paint, panel.count)
  posts.castShadow = posts.receiveShadow = true
  posts.frustumCulled = false
  scene.add(posts)
  const part = new T.Object3D()
  let last = NaN
  function box(
    x: number,
    y: number,
    d: number,
    w: number,
    h: number,
    b: number,
    index: number,
    angle = 0,
    foot?: number,
  ) {
    part.position.set(x, y, -d)
    part.scale.set(w, h, b)
    part.rotation.y = angle
    part.updateMatrix()
    panel.setX(posts.count, index)
    wand.setXY(posts.count, foot ?? 0, foot === undefined ? 0 : 0.033)
    posts.setMatrixAt(posts.count++, part.matrix)
  }
  function post({ x, d, yaw, labels }: ReturnType<typeof junctions>[number]) {
    const y = height(x, d)
    const top = 2.03 + 0.84 * (labels.length - 1)
    box(x, y + top / 2 - 0.21, d, 0.18, top + 0.92, 0.18, timber, yaw)
    box(x, y + 0.2, d, 0.21, 0.65, 0.21, rim, yaw)
    box(x, y + 0.57, d, 0.2, 0.09, 0.2, reflector, yaw)
    const u = x + Math.sin(yaw) * 0.15
    const v = d - Math.cos(yaw) * 0.15
    for (const [i, label] of labels.entries()) {
      const h = y + top - i * 0.84
      box(u, h, v, 3.18, 0.79, 0.12, 3 * label.trail + 1 + label.arrow, yaw)
    }
    box(u, y + top + 0.43, v, 3.24, 0.098, 0.24, snow, yaw)
  }
  const cache = new Map<number, ReturnType<typeof junctions>>()
  return (distance: number, x: number) => {
    if (mountain) update(x, distance)
    const start = Math.floor(distance / 16) * 16
    posts.visible = !!mountain
    if (!mountain || start === last) return
    last = start
    posts.count = 0
    const from = Math.max(0, start - 32),
      to = start + 224
    for (const base of cache.keys()) if (base + valleyLength < from || base > to) cache.delete(base)
    const signs: ReturnType<typeof junctions> = []
    for (
      let base = Math.floor(from / valleyLength) * valleyLength;
      base <= to;
      base += valleyLength
    ) {
      const valley = cache.get(base) ?? junctions(id, base)
      cache.set(base, valley)
      for (const sign of valley)
        if (sign.d >= from && sign.d <= to) {
          signs.push(sign)
          post(sign)
        }
    }
    for (let d = from; d <= to; d += 16) {
      const q = d % valleyLength
      if (q < 64 || valleyLength - q < 32) continue
      const mid = center(d)
      // routes() returns a scratch row. Height queries for a different
      // station must never overwrite the locations of the other trails.
      const paths = routes(id, d)
      for (let i = 0; i < paths.length; i++) {
        const link = i > 4
        if ((d / 16 + i) % 2 || (id === 'pass' && i === 2 && q < 96)) continue
        // One wand on alternating shoulders. Skip the shared throat of
        // a fork and both sides of a merge until there is a clear bank.
        if (i !== 2) {
          const parent = i === 0 ? 1 : i === 4 ? 3 : 2
          if (Math.abs(paths[i] - paths[parent]) < 13) continue
          if (link && Math.abs(paths[i] - paths[i === 5 ? 1 : 3]) < 13) continue
        }
        const edge = (Math.floor(d / 32) + i) % 2 ? 1 : -1
        const u = paths[i] + edge * (link ? 4.7 : 5.55)
        if (paths.some((v, j) => j !== i && Math.abs(v - u) < 4.5)) continue
        const x = mid + u
        if (signs.some((sign) => Math.abs(sign.d - d) < 16 && Math.abs(sign.x - x) < 14)) continue
        const y = height(x, d),
          h = link ? 1.46 : 1.95
        const band = link ? reflector : grade + (i < 2 ? 0 : i < 4 ? 1 : 2)
        box(x, y + h / 2 - 0.46, d, 0.058, h + 0.18, 0.058, timber, 0, y)
        box(x, y + h - 0.26, d, 0.083, 0.52, 0.083, band, 0, y)
        box(x, y + h - 0.46, d, 0.087, 0.068, 0.087, snow, 0, y)
        box(x, y + h + 0.055, d, 0.088, 0.108, 0.088, reflector, 0, y)
      }
    }
    posts.instanceMatrix.needsUpdate = panel.needsUpdate = wand.needsUpdate = true
  }
}
