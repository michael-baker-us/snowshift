import * as T from 'three/webgpu'
import { length, pisteColumns } from './course.ts'
import { float, uniform, texture, vec2 } from 'three/tsl'

// Refine only the stretch around the sled, using the same underlying slope,
// drifts and tree occlusion as the distant piste. All distances in metres.
const coarse = pisteColumns,
  across = 3,
  along = 6
const span = 18,
  advance = 3
const columns = (coarse - 1) * across + 1,
  rows = span * 2 * along + 1
const fields = { position: 3, normal: 3, powder: 1, ice: 1, ao: 1, lateral: 1 }
const stride = 10,
  pitch = columns * stride

export function surface(material?: T.Material) {
  const geo = new T.BufferGeometry()
  const data = new Float32Array(rows * pitch)
  // DynamicDrawUsage forces a transfer every frame in the node renderer.
  // Only follow() changes this grid, once per three metres of travel.
  const buffer = new T.InterleavedBuffer(data, stride)
  let offset = 0
  for (const [name, size] of Object.entries(fields)) {
    geo.setAttribute(name, new T.InterleavedBufferAttribute(buffer, size, offset))
    offset += size
  }
  const indices = new Uint32Array((columns - 1) * (rows - 1) * 6)
  let n = 0
  for (let j = 1; j < rows; j++) {
    for (let i = 1; i < columns; i++) {
      const k = j * columns + i
      // Collapse both edges to the exact vertices of the coarse grid.
      const snap = j === rows - 1 ? i % across : 0
      const prev = j === rows - 1 ? (i - 1) % across : 0
      const backLeft = k - columns - 1 - (j === 1 ? (i - 1) % across : 0)
      const backRight = k - columns - (j === 1 ? i % across : 0)
      indices[n++] = backLeft
      indices[n++] = backRight
      indices[n++] = k - snap
      indices[n++] = backLeft
      indices[n++] = k - snap
      indices[n++] = k - 1 - prev
    }
  }
  geo.setIndex(new T.BufferAttribute(indices, 1))
  const mesh = new T.Mesh(geo, material)
  mesh.frustumCulled = false
  mesh.receiveShadow = true
  // Resample the curved grid onto world-aligned cells for GPU particle
  // collisions. Local heights preserve centimetres over a long descent.
  const halfSpan = 130,
    w = 4 * halfSpan + 1,
    h = span * 2 + 1
  const heights = new Uint16Array(w * h)
  const bed = new T.DataTexture(heights, w, h, T.RedFormat, T.HalfFloatType)
  bed.minFilter = bed.magFilter = T.LinearFilter
  const bounds = uniform(new T.Vector3())
  function updateBed(start: number) {
    const mid = Math.floor(columns / 2) * stride
    const left = Math.floor(data[mid]) - halfSpan
    const base = data[mid + 1]
    bounds.value.set(left, start, base)
    for (let j = 0; j < h; j++) {
      let k = j * along * pitch
      for (let i = 0; i < w; i++) {
        const x = left + i * 0.5
        while (data[k + stride] < x) k += stride
        const f = (x - data[k]) / (data[k + stride] - data[k])
        heights[j * w + i] = T.DataUtils.toHalfFloat(
          data[k + 1] - base + f * (data[k + stride + 1] - data[k + 1]),
        )
      }
    }
    bed.needsUpdate = true
  }
  function bedHeight(x: T.Node<'float'>, d: T.Node<'float'>) {
    const coord = vec2(x, d).sub(bounds.xy).mul(2).add(0.5).div(vec2(w, h))
    return texture(bed, coord).level(float(0)).r.add(bounds.z)
  }
  let origin = NaN
  function follow(d: number, sections: ReadonlyMap<number, { mesh: T.Mesh; rear?: T.Mesh }>) {
    const start = Math.floor(d / advance) * advance - 12
    if (origin === start) return
    const shift = (start - origin) * 2 * along
    let first = 0
    if (shift > 0 && shift < rows) {
      data.copyWithin(0, shift * pitch)
      first = rows - shift
    }
    origin = start
    const end = start + span
    for (const [id, { mesh, rear }] of sections) {
      if (rear) {
        const back = Math.max(0, start - id * length)
        rear.visible = back > 0
        rear.geometry.setDrawRange(0, Math.min(back, length) * 2 * (coarse - 1) * 6)
      }
      const skip = Math.max(0, end - id * length)
      mesh.visible = skip < length
      if (mesh.visible) mesh.geometry.setDrawRange(skip * 2 * (coarse - 1) * 6, Infinity)
    }
    for (let j = first; j < rows; j++) {
      if (j % along) continue
      const distance = start + j / (along * 2)
      const id = Math.floor(distance / length)
      const attrs = sections.get(id)!.mesh.geometry.attributes
      const base = (distance - id * length) * 2 * coarse
      let dest = j * pitch
      for (const name of Object.keys(fields) as (keyof typeof fields)[]) {
        const src = attrs[name].array,
          size = fields[name]
        for (let i = 0; i < coarse; i++) {
          const k = dest + i * across * stride
          for (let f = 0; f < size; f++) {
            const a = src[(base + i) * size + f]
            data[k + f] = a
            if (i === coarse - 1) continue
            const step = (src[(base + i + 1) * size + f] - a) / across
            for (let u = 1; u < across; u++) data[k + f + u * stride] = a + step * u
          }
        }
        dest += size
      }
      if (j === 0) continue
      const a = (j - along) * pitch
      for (let v = 1; v < along; v++) {
        for (let i = a; i < a + pitch; i++)
          data[i + v * pitch] = data[i] + (data[i + along * pitch] - data[i]) * (v / along)
      }
    }
    updateBed(start)
    buffer.needsUpdate = true
  }
  return {
    mesh,
    follow,
    bedHeight,
    reset() {
      origin = NaN
    },
  }
}
