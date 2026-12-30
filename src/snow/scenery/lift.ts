import type { ArtStyle } from '../../shared/art.ts'
import type { WindField } from '../atmosphere/wind.ts'
import * as T from 'three/webgpu'
import { sceneryEnd, visibility } from './visibility.ts'
import { center, height } from '../terrain/heightfield.ts'
import { length, liftOffset, pisteOffsets } from '../terrain/course.ts'
import { mountainLimit } from '../terrain/trails.ts'

type Place = (
  name: string,
  x: number,
  y: number,
  d: number,
  ry: number,
  sx: number,
  sy: number,
  sz: number,
  rz: number,
  rx: number,
  weight: number,
  shearYX?: number,
) => void

const spacing = 38
const outer = (Math.floor(mountainLimit / spacing - 0.5) + 0.5) * spacing
const mastHeight = 18 // Blender Tower origin is at the sheaves.
const sag = 0.52
const reach = 2.2
// Hanging cabin, accumulated snow, clearance below the basket and cable sag.
const clearance = 4.4 + 1.5 + 2.2 + sag

export function liftProfile(index: number, miniature = false) {
  const d = index * length + liftOffset
  const a = center(d)
  const floor = height(a, d)
  const supports = []
  for (let u = -outer; u <= outer; u += spacing) {
    const ground = height(a + u, d)
    const y =
      Math.abs(u) === spacing / 2
        ? floor + 11.9 + u * 0.086 + (miniature && u > 0 ? 3.04 : 0)
        : ground + 12
    supports.push({ x: a + u, y, ground, scale: 1 })
  }

  // Survey the whole swath swept by both cabins once per streamed crossing.
  // The uphill edge of the basket can reach a bank before the grip does.
  function required(u: number) {
    let peak = -Infinity
    for (let dz = -4; dz <= 4; dz += 2) peak = Math.max(peak, height(a + u, d + dz))
    return peak + clearance
  }
  for (let i = 1; i < supports.length; i++) {
    const left = supports[i - 1],
      right = supports[i]
    const rise = right.y - left.y
    let extra = 0
    for (let dx = -3; dx <= spacing + 3; dx += 2) {
      const t = T.MathUtils.clamp((dx - Math.sign(rise) * reach) / spacing, 0, 1)
      extra = Math.max(extra, required(left.x - a + dx) - (left.y + t * rise))
    }
    // Raising a shared sheave can only improve clearance on the previous span.
    left.y += extra
    right.y += extra
  }
  // Keep the last real towers on solid snow. Carry the line over the crests
  // and out past the far plane, without placing floating masts in the sky.
  const first = supports[0],
    last = supports[supports.length - 1]
  for (let u = outer - reach; u <= pisteOffsets[pisteOffsets.length - 1] + reach; u += 2) {
    first.y = Math.max(first.y, required(-u))
    last.y = Math.max(last.y, required(u))
  }
  for (const post of supports) post.scale = Math.max(1, (post.y - post.ground + 2) / mastHeight)

  const extension = 2048
  const points = [
    { x: first.x - extension, y: first.y + extension * 0.12 },
    ...supports,
    { x: last.x + extension, y: last.y + extension * 0.12 },
  ]
  const spans = points.slice(1).map((end, i) => {
    const { x, y } = points[i]
    return { x, y, run: end.x - x, rise: end.y - y }
  })
  return { index, miniature, a, d, supports, spans }
}

function dip(t: number) {
  return 4 * sag * t * (1 - t)
}

type Profile = ReturnType<typeof liftProfile>
export function cableY(x: number, profile: Profile) {
  const i = Math.floor((x - profile.a + outer) / spacing) + 1
  const span = profile.spans[T.MathUtils.clamp(i, 0, profile.spans.length - 1)]
  const t = (x - span.x) / span.run
  return span.y + t * span.rise - dip(t)
}

export function cableRadius(style: ArtStyle) {
  return style === 'pixel' ? 0.113 : style === 'original' ? 0.034 : 0.094
}

// A single sagging tube is instanced between every pair of sheaves. Shear
// along X keeps the end rings vertical and coincident even on steep grades.
export function cableGeometry(style: ArtStyle = 'original') {
  const line = new T.LineCurve3(new T.Vector3(), new T.Vector3(spacing, 0, 0))
  const tube = new T.TubeGeometry(line, 19, cableRadius(style), 6, false)
  const pos = tube.attributes.position
  for (let i = 0; i < pos.count; i++) pos.setY(i, pos.getY(i) - dip(pos.getX(i) / spacing))
  return tube
}

export function lift(
  put: Place,
  profile: Profile,
  time: number,
  wind: number | WindField,
  weight = 1,
  singleLine = false,
  riderX = profile.a,
  inView?: (x: number, y: number, d: number, radius: number) => boolean,
) {
  const { index, d, a } = profile
  for (const post of profile.supports) {
    const half = (mastHeight * post.scale) / 2
    if (inView && !inView(post.x, post.y - half, d, half + 3)) continue
    put('Tower', post.x, post.y, d, 0, 1, post.scale, 1, 0, 0, weight)
  }
  for (const side of [-1, 1]) {
    if (singleLine && side > 0) break
    const lane = d + side * 2
    for (const { x, y, run, rise } of profile.spans) {
      if (inView && !inView(x + run / 2, y + rise / 2, lane, Math.hypot(run, rise) / 2 + 1))
        continue
      put('Cable', x, y, lane, 0, run / spacing, 1, 1, 0, 0, weight, rise / spacing)
    }
    // The rider only selects which part of the moving line to draw. Cabin
    // positions stay anchored to the crossing through traverses and style swaps.
    const phase = a + side * ((time * 3.22 + index * 4.1 + (side > 0 ? 8 : 19)) % spacing)
    const first = Math.ceil((riderX - sceneryEnd - phase) / spacing)
    for (let x = phase + first * spacing; x < riderX + sceneryEnd; x += spacing) {
      const y = cableY(x, profile)
      if (inView && !inView(x, y - 2, lane, 4)) continue
      const visible = weight * visibility('Lift', Math.abs(x - riderX), 1)
      if (!visible) continue
      const gust = typeof wind === 'number' ? wind : wind.at(x, lane, 10)
      const sway = 0.006 * Math.sin(time * 2.57 + (x - a) * 0.041) + gust * 0.0036
      const angle = 0.004 * Math.cos((x - a) * 0.19 + time) + gust * 0.0016
      const cabin = (name: string) =>
        put(
          name,
          x,
          y,
          lane,
          side < 0 ? Math.PI : 0,
          profile.miniature ? 1.113 : 1,
          profile.miniature ? 1.043 : 1,
          1,
          sway * side,
          angle * side,
          visible,
        )
      cabin('Lift')
      if (!profile.miniature) {
        cabin('Glazing')
        if (side > 0) cabin('Basket')
      }
    }
  }
}
