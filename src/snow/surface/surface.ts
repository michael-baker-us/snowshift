import { deck, high } from '../crown/layout.ts'
import { sharePiste } from './piste.ts'
import { drawPiste, snowColumns } from './pisteGrid.ts'
import { mountainLimit } from '../terrain/trails.ts'
import * as T from 'three/webgpu'
import { inPark } from '../terrain/park.ts'
import { center } from '../terrain/heightfield.ts'
import { length, pisteColumns } from '../terrain/course.ts'
import { float, uniform, texture, vec2 } from 'three/tsl'

// Refine only the stretch around the sled, using the same underlying slope,
// drifts and tree occlusion as the distant piste. All distances in metres.
const span = 18,
  advance = 3
const fields = { position: 3, normal: 3, powder: 1, ice: 1, ao: 1, lateral: 1 }
const stride = 10

// Three merges and clears ranges on upload. A standby style may advance many
// times between draws. Dropping a pending index patch leaves a second gap
// that rolls through the visible snow on every lap of the ring.
function queueUpload(
  target: T.BufferAttribute | T.InterleavedBuffer,
  start: number,
  count: number,
) {
  const ranges = target.updateRanges
  const size = target.array.length
  if (ranges[0]?.count === size) return
  // Bound the queue for a long hidden run (six seam patches per advance).
  if (count === size || ranges.length >= 6 * (span / advance)) {
    target.clearUpdateRanges()
    target.addUpdateRange(0, size)
  } else target.addUpdateRange(start, count)
}

export function surface(material?: T.Material, refine = false, limited = false, mobile = false) {
  // Spend the extra vertices on the track, not the entire 430 m face.
  // Miniature needs a denser grid for the individually displaced fibres.
  const along = refine ? (limited || mobile ? 4 : 6) : limited ? 2 : mobile ? 3 : 4
  let pisteOffsets = snowColumns()
  let coarse = pisteOffsets.length
  const columns = refine ? (pisteColumns - 1) * 3 + 1 : pisteColumns + 136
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
  // Rows live in a ring. Only the two seams and the gap separating them
  // differ from the regular topology, even when a strip wraps in memory.
  const strip = (columns - 1) * 6
  const indices = new Index(rows * strip)
  let head = 0
  const row = (j: number) => (head + j) % rows
  const split = new Uint16Array(pisteColumns)
  const join = new Uint16Array(columns)
  const index = new T.BufferAttribute(indices, 1)
  geo.setIndex(index)
  function connect(j: number, seam: 'back' | 'front' | 'gap' | 'plain') {
    let n = j * strip
    if (seam === 'gap') {
      indices.fill(0, n, n + strip)
      return
    }
    const a = j * columns,
      b = ((j + 1) % rows) * columns
    for (let i = 1; i < columns; i++) {
      const left = a + (seam === 'back' ? join[i - 1] : i - 1)
      const right = a + (seam === 'back' ? join[i] : i)
      const front = b + (seam === 'front' ? join[i] : i)
      indices[n++] = left
      indices[n++] = right
      indices[n++] = front
      indices[n++] = left
      indices[n++] = front
      indices[n++] = b + (seam === 'front' ? join[i - 1] : i - 1)
    }
  }
  for (let j = 0; j < rows; j++) connect(j, 'plain')

  function moveSeams(shift: number) {
    function patch(j: number, seam: Parameters<typeof connect>[1]) {
      connect(j, seam)
      queueUpload(index, j * strip, strip)
    }
    if (shift) {
      patch(row(rows - 2), 'plain')
      patch(row(rows - 1), 'plain')
      patch(head, 'plain')
      head = row(shift)
    }
    patch(row(rows - 2), 'front')
    patch(row(rows - 1), 'gap')
    patch(head, 'back')
    index.needsUpdate = true
  }
  // Keep the vertex count fixed. Reserve a vertex for every coarse column
  // and spend the extra columns in three bands around the active tracks.
  function layout(focus: number) {
    const extra = columns - coarse
    for (let i = 0; i < coarse; i++) {
      const x = pisteOffsets[i] - focus
      const band = (r: number) => T.MathUtils.clamp(0.5 + x / (2 * r), 0, 1)
      // The fenced park can keep the entire corridor dense at once.
      // Crossing a rail lane never needs a full regrid or buffer upload.
      const offset = inPark ? band(14) : 0.6 * band(4) + 0.25 * band(9) + 0.15 * band(24)
      split[i] = i + Math.round(extra * offset)
    }
    for (let i = 0; i < coarse - 1; i++) join.fill(split[i], split[i], split[i + 1])
    join[columns - 1] = columns - 1
  }
  let focus = 0
  layout(focus)
  const mesh = new T.Mesh(geo, material)
  mesh.frustumCulled = false
  mesh.receiveShadow = true
  // A visible interval of the ring takes at most two draw ranges. Both
  // read the very same buffers. Do not draw the gap or rows behind the lens.
  const wrap = sharePiste(geo, material)
  wrap.frustumCulled = wrap.visible = false
  function show(visibleFrom: number) {
    const skip = T.MathUtils.clamp(Math.floor((visibleFrom - origin) * 2 * along), 0, rows - 1)
    const start = row(skip)
    const count = rows - 1 - skip
    const first = Math.min(count, rows - start)
    mesh.visible = first > 0
    geo.setDrawRange(start * strip, first * strip)
    wrap.visible = count > first
    if (wrap.visible) wrap.geometry.setDrawRange(0, (count - first) * strip)
  }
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
  let roof = false
  function updateBed(start: number, focusX: number) {
    const mid = split[(coarse - 1) / 2] * stride
    const left = Math.floor(focusX) - halfSpan
    const base = data[head * pitch + mid + 1]
    bounds.value.set(left, start, base)
    for (let j = 0; j < h; j++) {
      let k = row(j * along) * pitch
      const last = k + (columns - 2) * stride
      for (let i = 0; i < w; i++) {
        const x = left + i * 0.5
        while (k < last && data[k + stride] < x) k += stride
        const f = T.MathUtils.clamp((x - data[k]) / (data[k + stride] - data[k]), 0, 1)
        const pixel = (j * w + i) * channels
        // Replace only the local contact sampler. The lower mesh must
        // remain intact and visible through the opening.
        const d = start + j * 0.5
        const a = roof ? deck(x, d) : undefined
        if (a) {
          heights[pixel] = T.DataUtils.toHalfFloat(high(a, x, d) + 0.096 - base)
          if (refine) heights[pixel + 1] = 0
          continue
        }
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
  let attached: ReadonlyMap<number, { mesh: T.Mesh }> | undefined
  function regrid(next: number) {
    focus = next
    layout(focus)
    origin = NaN
  }
  function follow(
    d: number,
    sections: ReadonlyMap<number, { mesh: T.Mesh }>,
    x = center(d),
    upper = false,
  ) {
    const changed = roof !== upper
    roof = upper
    const start = Math.floor(d / advance) * advance - 12
    const lateral = T.MathUtils.clamp(x - center(d), -mountainLimit, mountainLimit)
    // Centre the next band a little ahead of a traverse. Four metre cells
    // overlap by 1.2 m, preventing repeated rebuilds at a cell boundary.
    if (!inPark && Math.abs(lateral - focus) > 2.6) regrid(Math.round(lateral / 4) * 4)
    // A second look may have just attached its own tiles to this patch.
    if (origin !== start || attached !== sections) {
      attached = sections
      const end = start + span
      for (const [id, { mesh }] of sections) {
        const skip = Math.max(0, end - id * length)
        mesh.visible = skip < length
        if (mesh.visible) drawPiste(mesh.geometry, skip, id * length - end >= 108)
      }
    }
    if (origin === start) {
      if (changed || Math.abs(x - bounds.value.x - halfSpan) > 12) updateBed(start, x)
      return false
    }
    const shift = (start - origin) * 2 * along
    const rolling = shift > 0 && shift < rows - 1
    const first = rolling ? rows - shift : 0
    moveSeams(rolling ? shift : 0)
    if (rolling) {
      const offset = row(first)
      const count = Math.min(rows - offset, shift)
      queueUpload(buffer, offset * pitch, count * pitch)
      if (count < shift) queueUpload(buffer, 0, (shift - count) * pitch)
    } else if (buffer.version) {
      // A regrid supersedes every strip. Initial creation already copies all rows.
      queueUpload(buffer, 0, data.length)
    }
    origin = start
    for (let j = first; j < rows; j++) {
      if (j % along) continue
      const distance = start + j / (along * 2)
      const id = Math.floor(distance / length)
      const attrs = sections.get(id)!.mesh.geometry.attributes
      const base = (distance - id * length) * 2 * coarse
      let dest = row(j) * pitch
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
      const a = row(j - along) * pitch,
        b = row(j) * pitch
      for (let v = 1; v < along; v++) {
        const target = row(j - along + v) * pitch
        const t = v / along
        for (let i = 0; i < pitch; i++)
          data[target + i] = data[a + i] + (data[b + i] - data[a + i]) * t
      }
    }
    updateBed(start, x)
    buffer.needsUpdate = true
    // Let the standby view defer its own full rebuild on this frame.
    return !rolling
  }
  return {
    mesh,
    buffer,
    wrap,
    show,
    get front() {
      return origin + span
    },
    get back() {
      return origin
    },
    follow,
    bedHeight,
    bedIce,
    detach(sections: ReadonlyMap<number, { mesh: T.Mesh }>) {
      if (attached === sections) attached = undefined
    },
    reset() {
      pisteOffsets = snowColumns()
      coarse = pisteOffsets.length
      regrid(0)
    },
  }
}
