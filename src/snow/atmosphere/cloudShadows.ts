import { cloudSize, cirrusSize } from './clouds.ts'
import { mountainGrade } from './conditions.ts'
import * as T from 'three/webgpu'
import { nextPeriod, startHours } from './day.ts'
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
const skyDepth = (sun: T.Vector3, grade: number) => Math.max(0.14, sun.y - grade * sun.z)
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

function axis() {
  return { a: 0, b: 0, t: 0 }
}
type Axis = ReturnType<typeof axis>

function locate(out: Axis, uv: number, size: number, stride: number) {
  const p = (uv - Math.floor(uv)) * size + size - 0.5
  const i = Math.floor(p)
  out.a = (i % size) * stride
  out.b = ((i + 1) % size) * stride
  out.t = p - i
}

function sample(bytes: Uint8Array<ArrayBuffer>, x: Axis, y: Axis, z: Axis) {
  const low = bilinear(bytes, z.a, x.a, x.b, y.a, y.b, x.t, y.t)
  const high = bilinear(bytes, z.b, x.a, x.b, y.a, y.b, x.t, y.t)
  return lerp(low, high, z.t) / 255
}

const probeX = axis(),
  probeY = axis(),
  probeZ = axis()

export function cloudSample(
  bytes: Uint8Array<ArrayBuffer>,
  x: number,
  y: number,
  z: number,
  n: number = cloudSize(bytes),
) {
  locate(probeX, x, n, 1)
  locate(probeY, y, n, n)
  if (bytes.length === n * n)
    return bilinear(bytes, 0, probeX.a, probeX.b, probeY.a, probeY.b, probeX.t, probeY.t) / 255
  locate(probeZ, z, n, n * n)
  return sample(bytes, probeX, probeY, probeZ)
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

const sampleCount = 12
const slices = Array.from({ length: sampleCount }, (_, i) => {
  const h = (i + 0.5) / sampleCount
  return {
    height: (h - 0.5) * lowCloud.thickness,
    w: h * 0.148 + 0.29,
    edge: (h - 0.5) ** 2 * 0.98,
  }
})

// Integrate the column through a point on the mid-plane. The column is
// periodic, including the erosion octave, so one small tile covers the pass.
function transmission(bytes: Uint8Array<ArrayBuffer>, sun: T.Vector3, u: number, v: number, grade: number) {
  const depth = skyDepth(sun, grade)
  const bias = clearing(sun)
  let mass = 0
  for (const { height, w, edge } of slices) {
    const offset = height / (depth * lowCloud.period)
    const x = u + sun.x * offset
    const z = v + sun.z * offset
    const field = cloudSample(bytes, x, z, w) - bias - edge
    // Even the densest erosion sample can only add 0.09.
    if (field <= 0.4) continue
    const fine = cloudSample(bytes, x * 4 + 0.07, z * 4, w * 4)
    mass += smooth(0.49, 0.82, field + 0.18 * (fine - 0.5))
  }
  return Math.exp((-mass * lowCloud.extinction) / (depth * slices.length))
}

// In a horizontal slice every pixel in a column has the same X samples,
// and every pixel in a row shares its Y samples. Resolve repeat wrapping
// and interpolation once per axis instead of for every ray through the sky.
// Synchronous scratch storage, shared across partial bakes and displays.
const columns = Array.from({ length: shadowSize }, axis)
const erosion = Array.from({ length: shadowSize }, axis)
const row = axis(),
  fineRow = axis(),
  layer = axis(),
  fineLayer = axis()
const mass = new Float64Array(shadowSize ** 2)

export function bakeShadow(
  bytes: Uint8Array<ArrayBuffer>,
  sun: T.Vector3,
  tile = new Uint8Array(shadowSize ** 2),
  start = 0,
  end = shadowSize,
  grade = mountainGrade,
) {
  const depth = skyDepth(sun, grade)
  const bias = clearing(sun)
  const size = cloudSize(bytes)
  mass.fill(0, start * shadowSize, end * shadowSize)
  for (const { height, w, edge } of slices) {
    const offset = height / (depth * lowCloud.period)
    locate(layer, w, size, size * size)
    locate(fineLayer, w * 4, size, size * size)
    for (let j = 0; j < shadowSize; j++) {
      const u = (j + 0.5) / shadowSize + sun.x * offset
      locate(columns[j], u, size, 1)
      locate(erosion[j], u * 4 + 0.07, size, 1)
    }
    for (let y = start; y < end; y++) {
      const v = (y + 0.5) / shadowSize + sun.z * offset
      locate(row, v, size, size)
      locate(fineRow, v * 4, size, size)
      for (let x = 0; x < shadowSize; x++) {
        const field = sample(bytes, columns[x], row, layer) - bias - edge
        if (field <= 0.4) continue
        const fine = sample(bytes, erosion[x], fineRow, fineLayer)
        mass[y * shadowSize + x] += smooth(0.49, 0.82, field + 0.18 * (fine - 0.5))
      }
    }
  }
  for (let i = start * shadowSize; i < end * shadowSize; i++)
    tile[i] = Math.round(255 * Math.exp((-mass[i] * lowCloud.extinction) / (depth * slices.length)))
  return tile
}

// Blend adjacent half-hour shadow maps while the actual projection and
// lighting move every frame. Prefetch the next map several rows at a time.
// Only the current aspect's maps survive a rotation (432 KiB maximum).
export function shadowCache(bytes: Uint8Array<ArrayBuffer>, grade = mountainGrade) {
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
    bakeShadow(bytes, sun, tile, row, filling.row, grade)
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
    const rows = Math.max(4, Math.min(14, Math.ceil(2 * shadowSize * step) + 1))
    if (!maps.has((slot + 2) % 48)) get(slot + 2, rows)
    else {
      // When the clock is covered, spend the same row budget on the
      // time button's next preset. Never expose a partial texture.
      const preset = Math.floor(startHours[nextPeriod(hour)] * 2)
      get(maps.has(preset) ? preset + 1 : preset, rows)
    }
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
  grade = mountainGrade,
) {
  const depth = skyDepth(sun, grade)
  const height = camera.y - grade * camera.z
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
    : transmission(bytes, sun, x, z, grade)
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
