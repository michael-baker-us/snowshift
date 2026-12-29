import { BufferAttribute, type BufferGeometry } from 'three/webgpu'
import { length, pisteColumns } from '../terrain/course.ts'

// All tiles have the same topology. Keep a second range for the distant
// slope that spans three rows at a time but retains every vertex along the
// adjoining edges. Switching detail then only changes the draw parameters.
const indicesPerRow = (pisteColumns - 1) * 6
function indices(rows: number) {
  const Index = rows * pisteColumns >= 65535 ? Uint32Array : Uint16Array
  const full = (rows - 1) * indicesPerRow
  const data = new Index(full + Math.ceil((rows - 1) / 3) * indicesPerRow)
  let offset = 0
  for (const stride of [1, 3]) {
    for (let j = 0; j < rows - 1; j += stride) {
      const next = Math.min(j + stride, rows - 1)
      for (let i = 1; i < pisteColumns; i++) {
        const a = j * pisteColumns + i,
          b = next * pisteColumns + i
        data[offset++] = a - 1
        data[offset++] = a
        data[offset++] = b
        data[offset++] = a - 1
        data[offset++] = b
        data[offset++] = b - 1
      }
    }
  }
  return { data, full }
}

const tile = indices(length * 2 + 1)
export function finishPiste(geometry: BufferGeometry, rows: number) {
  const { data, full } = rows === length * 2 + 1 ? tile : indices(rows)
  // Compute normals once on the fine grid. Each mesh owns its attribute
  // for independent disposal, with one read-only index array on the CPU.
  geometry.setIndex(new BufferAttribute(data.subarray(0, full), 1))
  geometry.computeVertexNormals()
  geometry.setIndex(new BufferAttribute(data, 1))
  geometry.setDrawRange(0, full)
}

export function drawPiste(geometry: BufferGeometry, skip: number, distant: boolean) {
  const start = skip * 2 * indicesPerRow
  if (distant) geometry.setDrawRange(tile.full, tile.data.length - tile.full)
  else geometry.setDrawRange(start, Math.max(0, tile.full - start))
}
