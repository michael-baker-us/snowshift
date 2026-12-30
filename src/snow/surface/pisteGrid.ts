import { BufferAttribute, type BufferGeometry, type Frustum } from 'three/webgpu'
import { length, pisteOffsets } from '../terrain/course.ts'
import { inPark, inPrism, mountain } from '../terrain/park.ts'

// Keep the same samples under every jump, rail, spectator and tree on
// the banks. Beyond them the park is an unrideable, nearly linear slope.
// Keep the outermost vertex and the same width for the horizon fade.
const parkOffsets = pisteOffsets.filter(
  (x, i) => Math.abs(x) <= 45 || Math.min(i, pisteOffsets.length - 1 - i) % 9 === 0,
)
// Resolve both shoulders of the trial's ravines. Retain the mountain's
// vertex count and horizon so the shared rolling grid still fits.
const raceOffsets = pisteOffsets.map((_, i) => {
  const u = i - (pisteOffsets.length - 1) / 2
  return Math.sign(u) * (Math.abs(u) * 0.75 + Math.max(0, Math.abs(u) - 72) * 3.7)
})
export function snowColumns() {
  if (inPrism || mountain === 'crown') return raceOffsets
  return inPark ? parkOffsets : pisteOffsets
}

// Keep the identical triangles in two orders. The row order clips against
// the rolling snow underfoot. Whole tiles can skip offscreen column bands
// with a single draw and no per-frame index uploads.
const band = 12
function indices(rows: number, columns: number) {
  const indicesPerRow = (columns - 1) * 6
  const Index = rows * columns >= 65535 ? Uint32Array : Uint16Array
  const full = (rows - 1) * indicesPerRow
  const size = full + Math.ceil((rows - 1) / 3) * indicesPerRow
  const data = new Index(rows === tileRows ? 2 * size : size)
  let offset = 0
  function write(stride: number, first: number, end: number) {
    for (let j = 0; j < rows - 1; j += stride) {
      const next = Math.min(j + stride, rows - 1)
      for (let i = first + 1; i <= end; i++) {
        const a = j * columns + i,
          b = next * columns + i
        data[offset++] = a - 1
        data[offset++] = a
        data[offset++] = b
        data[offset++] = a - 1
        data[offset++] = b
        data[offset++] = b - 1
      }
    }
  }
  for (const stride of [1, 3]) write(stride, 0, columns - 1)
  if (rows === tileRows)
    for (const stride of [1, 3])
      for (let i = 0; i < columns - 1; i += band) write(stride, i, Math.min(i + band, columns - 1))
  return { index: new BufferAttribute(data, 1), full, size, indicesPerRow }
}

const tileRows = length * 2 + 1
const mountainTile = indices(tileRows, pisteOffsets.length)
const parkTile = indices(tileRows, parkOffsets.length)
function activeTile() {
  return inPark ? parkTile : mountainTile
}
export function finishPiste(geometry: BufferGeometry, rows: number) {
  const { index, full } = rows === tileRows ? activeTile() : indices(rows, snowColumns().length)
  geometry.setIndex(index)
  geometry.setDrawRange(0, full)
}

export function drawPiste(geometry: BufferGeometry, skip: number, distant: boolean) {
  const tile = activeTile()
  const start = skip * 2 * tile.indicesPerRow
  if (distant) geometry.setDrawRange(tile.full, tile.size - tile.full)
  else geometry.setDrawRange(start, Math.max(0, tile.full - start))
}

// Project a conservative box for each lateral band onto the frustum planes.
// The trail bends across a tile, so use the full interval of centre positions
// and allow extra height for snow displaced by the vertex shader.
export function drawVisiblePiste(geometry: BufferGeometry, view: Frustum, distant: boolean) {
  const tile = activeTile()
  const offsets = snowColumns()
  const last = offsets.length - 1
  const { min, max } = geometry.boundingBox!
  let first = 0,
    end = last
  for (const plane of view.planes) {
    const { x, y, z } = plane.normal
    const edge =
      plane.constant + y * (y < 0 ? min.y - 2 : max.y + 2) + z * (z < 0 ? min.z : max.z) + 0.1
    if (x > 0) {
      const left = -edge / x - (max.x - offsets[last])
      while (first < end && offsets[Math.min(last, first + band)] < left) first += band
    } else if (x < 0) {
      const right = -edge / x - (min.x - offsets[0])
      while (end > first && offsets[band * Math.floor((end - 1) / band)] > right)
        end = band * Math.floor((end - 1) / band)
    } else if (edge < 0) return false
    if (end <= first) return false
  }
  const perColumn = (distant ? tile.size - tile.full : tile.full) / last
  const start = tile.size + (distant ? tile.full : 0)
  geometry.setDrawRange(start + first * perColumn, (end - first) * perColumn)
  return true
}

// Integrate area-weighted face normals while the streamer has this pair of
// rows in cache. A completed row never needs to be visited by a later batch.
export function normalRow(p: Float32Array, out: Float32Array, row: number, last: boolean) {
  const pitch = snowColumns().length * 3
  const start = (row - 1) * pitch
  function face(a: number, b: number, c: number) {
    const ux = p[b] - p[a],
      uy = p[b + 1] - p[a + 1],
      uz = p[b + 2] - p[a + 2]
    const vx = p[c] - p[a],
      vy = p[c + 1] - p[a + 1],
      vz = p[c + 2] - p[a + 2]
    const x = uy * vz - uz * vy,
      y = uz * vx - ux * vz,
      z = ux * vy - uy * vx
    out[a] += x
    out[a + 1] += y
    out[a + 2] += z
    out[b] += x
    out[b + 1] += y
    out[b + 2] += z
    out[c] += x
    out[c + 1] += y
    out[c + 2] += z
  }
  for (let i = start + 3; i < start + pitch; i += 3) {
    face(i - 3, i, i + pitch)
    face(i - 3, i + pitch, i + pitch - 3)
  }
  const end = start + (last ? 2 : 1) * pitch
  for (let i = start; i < end; i += 3) {
    const x = out[i],
      y = out[i + 1],
      z = out[i + 2]
    const scale = 1 / Math.sqrt(x * x + y * y + z * z)
    out[i] *= scale
    out[i + 1] *= scale
    out[i + 2] *= scale
  }
}

export function drawRear(
  geometry: BufferGeometry,
  start: number,
  back: number,
  visibleFrom: number,
) {
  const { indicesPerRow } = activeTile()
  const first = Math.max(0, Math.floor((visibleFrom - start) * 2))
  const last = Math.min(length, back - start) * 2
  if (first >= last) return false
  geometry.setDrawRange(first * indicesPerRow, (last - first) * indicesPerRow)
  return true
}
