import type { WindField } from '../atmosphere/wind.ts'
import * as T from 'three/webgpu'
import { fade } from './visibility.ts'
import { center, height } from '../terrain/heightfield.ts'
import { length, liftOffset } from '../terrain/course.ts'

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
  return { index, miniature, a, d, y: (left.anchor + right.anchor) / 2, grade }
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
export function cableY(x: number, profile: ReturnType<typeof liftProfile>) {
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
  for (const side of [-1, 1]) {
    const x = side * tower
    put('Tower', a + x, y + cableY(x, profile), d, 0, 1, 1, 1, 0, 0, weight)
    if (singleLine && side > 0) continue
    put('Cable', a, y, d + side * 2, 0, 1, 1, 1, 0, 0, weight)
    const offset = (time * 3.22 + index * 4.1 + (side > 0 ? 8 : 19)) % 34
    for (let i = -2; i < 2; i++) {
      const u = (offset + i * 34) * side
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
          weight * fade(Math.abs(u), 54, 68),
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
