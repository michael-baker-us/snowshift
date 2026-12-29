import { drawPiste } from './pisteGrid.ts'
import { mountainLimit } from '../terrain/trails.ts'
import * as T from 'three/webgpu'
import { center } from '../terrain/heightfield.ts'
import { length, pisteColumns, pisteOffsets } from '../terrain/course.ts'
import { float, uniform, texture, vec2 } from 'three/tsl'

// Refine only the stretch around the sled, using the same underlying slope,
// drifts and tree occlusion as the distant piste. All distances in metres.
const coarse = pisteColumns
const span = 18,
  advance = 3
const fields = { position: 3, normal: 3, powder: 1, ice: 1, ao: 1, lateral: 1 }
const stride = 10

export function surface(material?: T.Material, refine = false) {
  // Spend the extra vertices on the track, not the entire 430 m face.
  // Miniature needs a denser grid for the individually displaced fibres.
  const along = refine ? 6 : 4
  const columns = refine ? (coarse - 1) * 3 + 1 : coarse + 136
  const rows = span * 2 * along + 1
  const pitch = columns * stride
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
  const Index = rows * columns >= 65535 ? Uint32Array : Uint16Array
  const indices = new Index((columns - 1) * (rows - 1) * 6)
  const split = new Uint16Array(coarse)
  const join = new Uint16Array(columns)
  const index = new T.BufferAttribute(indices, 1)
  geo.setIndex(index)
  function connect(j: number) {
    let n = (j - 1) * (columns - 1) * 6
    for (let i = 1; i < columns; i++) {
      const a = (j - 1) * columns,
        b = j * columns
      const left = a + (j === 1 ? join[i - 1] : i - 1)
      const right = a + (j === 1 ? join[i] : i)
      const front = b + (j === rows - 1 ? join[i] : i)
      indices[n++] = left
      indices[n++] = right
      indices[n++] = front
      indices[n++] = left
      indices[n++] = front
      indices[n++] = b + (j === rows - 1 ? join[i - 1] : i - 1)
    }
  }
  // Keep the vertex count fixed. Reserve a vertex for every coarse column
  // and spend the extra columns in three bands around the active tracks.
  function layout(focus: number) {
    const extra = columns - coarse
    for (let i = 0; i < coarse; i++) {
      const x = pisteOffsets[i] - focus
      const band = (r: number) => T.MathUtils.clamp(0.5 + x / (2 * r), 0, 1)
      split[i] = i + Math.round(extra * (0.6 * band(4) + 0.25 * band(9) + 0.15 * band(24)))
    }
    for (let i = 0; i < coarse - 1; i++) join.fill(split[i], split[i], split[i + 1])
    join[columns - 1] = columns - 1
    connect(1)
    connect(rows - 1)
  }
  let focus = 0
  layout(focus)
  for (let j = 2; j < rows - 1; j++) connect(j)
  const mesh = new T.Mesh(geo, material)
  mesh.frustumCulled = false
  mesh.receiveShadow = true
  // Resample the curved grid onto world-aligned cells for GPU particle
  // collisions. Local heights preserve centimetres over a long descent.
  // Only the local spray needs collision samples, even on the widest faces.
  const halfSpan = 36,
    w = 4 * halfSpan + 1,
    h = span * 2 + 1
  // Miniature also reads snow cover to keep individual fibres off the
  // polished ice. Pack it beside height only when that layer is drawn.
  const channels = refine ? 2 : 1
  const iceIndex = geo.getAttribute('ice') as T.InterleavedBufferAttribute
  const heights = new Uint16Array(w * h * channels)
  const bed = new T.DataTexture(heights, w, h, refine ? T.RGFormat : T.RedFormat, T.HalfFloatType)
  bed.minFilter = bed.magFilter = T.LinearFilter
  const bounds = uniform(new T.Vector3())
  function updateBed(start: number, focusX: number) {
    const mid = split[(coarse - 1) / 2] * stride
    const left = Math.floor(focusX) - halfSpan
    const base = data[mid + 1]
    bounds.value.set(left, start, base)
    for (let j = 0; j < h; j++) {
      let k = j * along * pitch
      const last = k + (columns - 2) * stride
      for (let i = 0; i < w; i++) {
        const x = left + i * 0.5
        while (k < last && data[k + stride] < x) k += stride
        const f = T.MathUtils.clamp((x - data[k]) / (data[k + stride] - data[k]), 0, 1)
        const pixel = (j * w + i) * channels
        heights[pixel] = T.DataUtils.toHalfFloat(
          data[k + 1] - base + f * (data[k + stride + 1] - data[k + 1]),
        )
        if (refine) {
          const at = k + iceIndex.offset
          heights[pixel + 1] = T.DataUtils.toHalfFloat(
            data[at] + f * (data[at + stride] - data[at]),
          )
        }
      }
    }
    bed.needsUpdate = true
  }
  function bedSample(x: T.Node<'float'>, d: T.Node<'float'>) {
    const coord = vec2(x, d).sub(bounds.xy).mul(2).add(0.5).div(vec2(w, h))
    return texture(bed, coord).level(float(0))
  }
  function bedHeight(x: T.Node<'float'>, d: T.Node<'float'>) {
    return bedSample(x, d).r.add(bounds.z)
  }
  function bedIce(x: T.Node<'float'>, d: T.Node<'float'>) {
    return bedSample(x, d).g
  }
  let origin = NaN
  function regrid(next: number) {
    focus = next
    layout(focus)
    // Only the boundary triangles change. The middle is a regular grid.
    const count = (columns - 1) * 6
    index.clearUpdateRanges()
    index.addUpdateRange(0, count)
    index.addUpdateRange(indices.length - count, count)
    index.needsUpdate = true
    origin = NaN
  }
  function follow(
    d: number,
    sections: ReadonlyMap<number, { mesh: T.Mesh; rear?: T.Mesh }>,
    x = center(d),
  ) {
    const start = Math.floor(d / advance) * advance - 12
    const lateral = T.MathUtils.clamp(x - center(d), -mountainLimit, mountainLimit)
    if (Math.abs(lateral - focus) > 2.6) regrid(Math.round(lateral / 2) * 2)
    if (origin === start) {
      if (Math.abs(x - bounds.value.x - halfSpan) > 12) updateBed(start, x)
      return
    }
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
      if (mesh.visible) drawPiste(mesh.geometry, skip, id * length - end >= 108)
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
          const k = dest + split[i] * stride
          for (let f = 0; f < size; f++) {
            const a = src[(base + i) * size + f]
            data[k + f] = a
            if (i === coarse - 1) continue
            const pieces = split[i + 1] - split[i]
            const step = (src[(base + i + 1) * size + f] - a) / pieces
            for (let u = 1; u < pieces; u++) data[k + f + u * stride] = a + step * u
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
    updateBed(start, x)
    buffer.needsUpdate = true
  }
  return {
    mesh,
    follow,
    bedHeight,
    bedIce,
    reset() {
      if (focus) regrid(0)
      origin = NaN
    },
  }
}
