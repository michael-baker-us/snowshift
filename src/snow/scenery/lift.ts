import type { WindField } from '../atmosphere/wind.ts'
import * as T from 'three/webgpu'
import { fade } from './visibility.ts'
import { center, height } from '../terrain/heightfield.ts'
import { length, liftOffset } from '../terrain/course.ts'
import {
  deck,
  deckHalfWidth,
  deckInset,
  deckThickness,
  pierX,
  pierZ,
  trussHeight,
} from './liftTerminal.ts'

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
) => void

const tower = 19
export const end = 76
const spacing = end / 2 // Four cabins per lane, from one terminal to the other.
const mastHeight = 18 // Blender Tower origin is at the sheaves.
const sag = 0.52

// Survey both lanes once when streaming the crossing. A cabin hangs 4.05 m
// below its grip. Allow for sway, the basket, drifts and a gap under the floor.
const drop = 4.4
const reach = 2.2
const driftAllowance = 1.5
const clearance = drop + driftAllowance + 2.2

export function liftProfile(index: number, miniature = false) {
  const d = index * length + liftOffset
  const a = center(d)
  const floor = height(a, d)
  function bank(side: number) {
    let anchor = floor + 11.9 + side * tower * 0.086
    // Raise the far support for the single miniature line before surveying the bank.
    if (miniature && side > 0) anchor += 3.04
    let grade = 0
    for (let r = 0; r <= end + reach; r++) {
      let peak = -Infinity
      for (let dz = -4; dz <= 4; dz++) peak = Math.max(peak, height(a + side * r, d + dz))
      const required = peak + clearance + sag
      // The uphill edge of the cabin reaches the bank before the grip does.
      const run = r - reach - tower
      if (run < 1) anchor = Math.max(anchor, required)
      else grade = Math.max(grade, (required - anchor) / run)
    }
    return { anchor, grade }
  }
  const left = bank(-1)
  const right = bank(1)
  const grade = new T.Vector3(left.grade, (right.anchor - left.anchor) / (2 * tower), right.grade)
  const line = { y: (left.anchor + right.anchor) / 2, grade }
  // Survey once. A terminal straddling a hollow needs all four feet
  // below the lowest corner, even on the downhill side of the platform.
  const supports = [-end, -tower, tower, end].map((u) => {
    const x = a + u
    const y = line.y + cableY(u, line)
    if (Math.abs(u) === tower)
      return { x, y, scale: Math.max(1, (y - height(x, d) + 2) / mastHeight) }
    const side = Math.sign(u)
    const base = x - side * deckInset
    // At the threshold the front of the basket reaches the deck before
    // its hanger. Lower the floor on steep spans without shifting the grip.
    const entry = end - deckInset - deckHalfWidth - reach
    const fall = y - (line.y + cableY(side * entry, line))
    const scale = Math.max(1, (fall + drop + 0.2) / (deck - deckThickness / 2))
    const platform = y - deck * scale
    let low = Infinity
    for (const dx of [-pierX, pierX])
      for (const dz of [-pierZ, pierZ]) low = Math.min(low, height(base + dx, d + dz))
    const sections = Math.max(1, Math.ceil((platform - low + 2) / trussHeight))
    return { x, y, scale, base, platform, sections }
  })
  return { index, miniature, a, d, ...line, supports }
}

// The three spans meet at the sheaves. Bake their horizontal distances and
// sag into the shared tube so the GPU and the moving grips use the same curve.
function runs(x: number, target: T.Vector3) {
  return target.set(
    Math.max(0, -x - tower),
    T.MathUtils.clamp(x, -tower, tower),
    Math.max(0, x - tower),
  )
}

function dip(x: number) {
  const r = Math.abs(x)
  const t = r <= tower ? (r + tower) / (2 * tower) : (r - tower) / (end - tower)
  return 4 * sag * t * (1 - t)
}

const spanRun = new T.Vector3()
export function cableY(x: number, profile: { grade: T.Vector3 }) {
  return runs(x, spanRun).dot(profile.grade) - dip(x)
}

export function cableGeometry(pixel = false, styled = false) {
  const line = new T.LineCurve3(new T.Vector3(-end, 0, 0), new T.Vector3(end, 0, 0))
  const tube = new T.TubeGeometry(line, end * 2, pixel ? 0.113 : styled ? 0.094 : 0.034, 6, false)
  const pos = tube.attributes.position
  const run = new T.BufferAttribute(new Float32Array(pos.count * 3), 3)
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i)
    runs(x, spanRun).toArray(run.array, 3 * i)
    pos.setY(i, pos.getY(i) - dip(x))
  }
  tube.setAttribute('cableRun', run)
  return tube
}

export function lift(
  put: Place,
  profile: ReturnType<typeof liftProfile>,
  time: number,
  wind: number | WindField,
  weight = 1,
  singleLine = false,
) {
  const { index, d, a, y } = profile
  for (const post of profile.supports) {
    if (post.sections === undefined) {
      put('Tower', post.x, post.y, d, 0, 1, post.scale, 1, 0, 0, weight)
      continue
    }
    put('Terminal', post.x, post.y, d, post.x < a ? Math.PI : 0, 1, post.scale, 1, 0, 0, weight)
    for (let i = 0; i < post.sections; i++)
      put('Trestle', post.base, post.platform - i * trussHeight, d, 0, 1, 1, 1, 0, 0, weight)
  }
  for (const side of [-1, 1]) {
    if (singleLine && side > 0) break
    put('Cable', a, y, d + side * 2, 0, 1, 1, 1, 0, 0, weight)
    const offset = (time * 3.22 + index * 4.1 + (side > 0 ? 8 : 19)) % spacing
    for (let i = -2; i < 2; i++) {
      const u = (offset + i * spacing) * side
      const gust = typeof wind === 'number' ? wind : wind.at(a + u, d + side * 2, 10)
      const sway = 0.006 * Math.sin(time * 2.57 + u * 0.041) + gust * 0.0036
      const angle = 0.004 * Math.cos(u * 0.19 + time) + gust * 0.0016
      const cabin = (name: string) =>
        put(
          name,
          a + u,
          y + cableY(u, profile),
          d + side * 2,
          side < 0 ? Math.PI : 0,
          profile.miniature ? 1.113 : 1,
          profile.miniature ? 1.043 : 1,
          1,
          sway * side,
          angle * side,
          // Only wrap once the cabin is inside the covered return bay.
          weight * fade(Math.abs(u), end - 2, end),
        )
      cabin('Lift')
      // The curved miniature hull already includes the glazing and trim.
      if (!profile.miniature) {
        cabin('Glazing')
        if (side > 0) cabin('Basket')
      }
    }
  }
}
