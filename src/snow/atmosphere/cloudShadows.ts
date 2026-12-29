import { cloudSize, cirrusSize } from './clouds.ts'
import { mountainGrade } from './conditions.ts'
import * as T from 'three/webgpu'
import { startHours } from './day.ts'
import { mix as lerp, smooth as smoothUnit } from '../../shared/math.ts'

// Distances are in cloud-space metres. The layers move at different
// scales for parallax. The apparent horizon stays below the winter sun.
export const lowCloud = {
  base: 136,
  thickness: 36,
  period: 624,
  scale: 3.8,
  x: 0.2314,
  z: 0.2849,
  speed: 0.65,
  extinction: 1.48,
} as const
export const highCloud = {
  height: 282,
  width: 1600,
  depth: 2360,
  scale: 6,
  x: 0.6281,
  z: 0.6128,
  speed: 0.83,
} as const
export const shadowSize = 96
const skyDepth = (sun: T.Vector3) => Math.max(0.14, sun.y - mountainGrade * sun.z)
// Clearer weather under the high midday sun.
export const clearing = (sun: T.Vector3) => smooth(0.048, 0.094, sun.y) * 0.13
export const smooth = (a: number, b: number, x: number) => {
  return smoothUnit((x - a) / (b - a))
}

// Match GPU repeat wrapping and trilinear filtering when baking the tile.
// Resolve the wrapping once per axis, outside the eight texel reads.
function bilinear(
  bytes: Uint8Array<ArrayBuffer>,
  p: number,
  i: number,
  j: number,
  a: number,
  b: number,
  u: number,
  v: number,
) {
  return lerp(
    lerp(bytes[p + a + i], bytes[p + a + j], u),
    lerp(bytes[p + b + i], bytes[p + b + j], u),
    v,
  )
}

export function cloudSample(
  bytes: Uint8Array<ArrayBuffer>,
  x: number,
  y: number,
  z: number,
  n: number = cloudSize(bytes),
) {
  const u = (x - Math.floor(x)) * n + n - 0.5
  const v = (y - Math.floor(y)) * n + n - 0.5
  const i = Math.floor(u) % n,
    j = (i + 1) % n
  const a = Math.floor(v) % n,
    b = (a + 1) % n
  const w = (z - Math.floor(z)) * n + n - 0.5
  const k = bytes.length === n * n ? 0 : Math.floor(w) % n
  const bottom = bilinear(
    bytes,
    k * n * n,
    i,
    j,
    a * n,
    b * n,
    u - Math.floor(u),
    v - Math.floor(v),
  )
  if (bytes.length === n * n) return bottom / 255
  const top = bilinear(
    bytes,
    ((k + 1) % n) * n * n,
    i,
    j,
    a * n,
    b * n,
    u - Math.floor(u),
    v - Math.floor(v),
  )
  return lerp(bottom, top, w - Math.floor(w)) / 255
}
// A low winter arc framed by the pass. Both lights travel left to right.
// Hand off the one shadow camera while both disks are behind the peaks.
export function sunDirection(
  narrow: number,
  hour = startHours.golden,
  result = new T.Vector3(),
  bearing = 0,
  lift = 0,
) {
  const t = hour - 12
  const distance = Math.abs(t)
  const phase = (t * Math.PI) / 12
  const reach = 0.34 - 0.2 * narrow
  const peak = 0.092 + narrow * 0.075
  const solarHeight =
    distance <= 6
      ? peak * Math.tanh((Math.cos(phase) * 0.22) / peak)
      : Math.max(-0.12, Math.cos(phase) * 0.32)
  const moonTime = t - Math.sign(t) * 12
  const moonHeight = Math.max(-0.12, 0.075 - 0.016 * moonTime ** 2)
  const night = smooth(7.5, 8.5, distance)
  const azimuth = bearing + reach * lerp(Math.sin(phase), Math.sin((moonTime * Math.PI) / 8), night)
  const elevation = lerp(solarHeight, moonHeight, night)
  result.set(Math.sin(azimuth), elevation, -Math.cos(azimuth)).normalize()
  if (lift) {
    result.y += lift * smooth(-0.02, 0.03, result.y)
    result.normalize()
  }
  return result
}

// Integrate the column through a point on the mid-plane. The column is
// periodic, including the erosion octave, so one small tile covers the pass.
function transmission(bytes: Uint8Array<ArrayBuffer>, sun: T.Vector3, u: number, v: number) {
  const depth = skyDepth(sun)
  const bias = clearing(sun)
  let mass = 0
  const n = 12
  for (let i = 0; i < n; i++) {
    const h = (i + 0.5) / n
    const offset = ((h - 0.5) * lowCloud.thickness) / (depth * lowCloud.period)
    const x = u + sun.x * offset,
      z = v + sun.z * offset,
      w = h * 0.148 + 0.29
    const field = cloudSample(bytes, x, z, w) - bias - (h - 0.5) ** 2 * 0.98
    // Even the densest erosion sample can only add 0.09.
    if (field <= 0.4) continue
    const fine = cloudSample(bytes, x * 4 + 0.07, z * 4, w * 4)
    mass += smooth(0.49, 0.82, field + 0.18 * (fine - 0.5))
  }
  return Math.exp((-mass * lowCloud.extinction) / (depth * n))
}

export function bakeShadow(
  bytes: Uint8Array<ArrayBuffer>,
  sun: T.Vector3,
  tile = new Uint8Array(shadowSize ** 2),
  start = 0,
  end = shadowSize,
) {
  for (let i = start * shadowSize; i < end * shadowSize; i++) {
    const u = ((i % shadowSize) + 0.5) / shadowSize
    const v = (Math.floor(i / shadowSize) + 0.5) / shadowSize
    tile[i] = Math.round(255 * transmission(bytes, sun, u, v))
  }
  return tile
}

// Blend adjacent half-hour shadow maps while the actual projection and
// lighting move every frame. Prefetch the next map several rows at a time.
// Only the current aspect's maps survive a rotation (432 KiB maximum).
export function shadowCache(bytes: Uint8Array<ArrayBuffer>) {
  const maps = new Map<number, Uint8Array<ArrayBuffer>>()
  let aspect: number,
    bearing: number,
    lift: number,
    lastHour = 0,
    filling: { index: number; tile: Uint8Array<ArrayBuffer>; sun: T.Vector3; row: number } | null =
      null
  function get(slot: number, rows = shadowSize) {
    const index = slot % 48
    if (maps.has(index)) return maps.get(index)!
    if (filling?.index !== index) {
      filling = {
        index,
        tile: new Uint8Array(shadowSize ** 2),
        sun: sunDirection(aspect, index / 2, undefined, bearing, lift),
        row: 0,
      }
    }
    const { tile, sun, row } = filling
    filling.row = Math.min(row + rows, shadowSize)
    bakeShadow(bytes, sun, tile, row, filling.row)
    if (filling.row === shadowSize) {
      maps.set(index, tile)
      filling = null
    }
    return tile
  }
  return (hour: number, narrow: number, heading = 0, raise = 0) => {
    if (aspect !== narrow || bearing !== heading || lift !== raise) {
      bearing = heading
      aspect = narrow
      lift = raise
      lastHour = hour
      maps.clear()
      filling = null
    }
    const slot = Math.floor(hour * 2)
    const a = get(slot),
      b = get(slot + 1)
    // A 30-second day on a phone can have fewer than 20 frames per
    // half hour. Spread the next tile over those frames, including midnight.
    const step = (hour - lastHour + 24) % 24
    get(slot + 2, Math.max(4, Math.min(14, Math.ceil(2 * shadowSize * step) + 1)))
    lastHour = hour
    return { a, b, mix: hour * 2 - slot }
  }
}

// The camera probe and surface shaders intersect the very same two layers.
export function sunlight(
  bytes: Uint8Array<ArrayBuffer>,
  highBytes: Uint8Array<ArrayBuffer>,
  camera: T.Vector3,
  sun: T.Vector3,
  wind: number,
  tile?: Uint8Array<ArrayBuffer>,
  next = tile,
  weight = 0,
) {
  const depth = skyDepth(sun)
  const height = camera.y - mountainGrade * camera.z
  const t = (lowCloud.base + lowCloud.thickness / 2 - height / lowCloud.scale) / depth
  const x =
    (camera.x / lowCloud.scale + sun.x * t - wind * lowCloud.speed) / lowCloud.period + lowCloud.x
  const z =
    (camera.z / lowCloud.scale + sun.z * t - wind * lowCloud.speed * 0.23) / lowCloud.period +
    lowCloud.z
  const low = tile
    ? lerp(
        cloudSample(tile, x, z, 0, shadowSize),
        cloudSample(next ?? tile, x, z, 0, shadowSize),
        weight,
      )
    : transmission(bytes, sun, x, z)
  const far = (highCloud.height - height / highCloud.scale) / depth
  const u =
    (camera.x / highCloud.scale + sun.x * far - wind * highCloud.speed) / highCloud.width +
    highCloud.x
  const v =
    (camera.z / highCloud.scale + sun.z * far + wind * highCloud.speed * 0.15) / highCloud.depth +
    highCloud.z
  const sheet = cloudSample(highBytes, u, v, 0, cirrusSize(highBytes))
  return low * (1 - 0.77 * smooth(0.38, 0.74, sheet - clearing(sun)))
}
