import { routeDistance } from '../prism/route.ts'
import { finishPiste, normalRow, snowColumns } from './pisteGrid.ts'
import type { Prop } from '../types.ts'
import { trailGap } from '../terrain/trails.ts'
import { mountain, inPrism } from '../terrain/park.ts'
import { blanket, center, height, powderDepth, surfaceIce } from '../terrain/heightfield.ts'
import * as T from 'three/webgpu'

// Only a small ring of vertices around each chalet changes with Miniature.
// Store both rounded heights while the terrain samples are already hot.
const aprons = new WeakMap<T.BufferGeometry, Float32Array>()

// Piste attributes are immutable. Each renderer needs its own draw ranges
// and disposal events, but can read the same snow heights and normals.
export function sharePiste(source: T.BufferGeometry, ground?: T.Material) {
  const geometry = new T.BufferGeometry()
  for (const [key, value] of Object.entries(source.attributes)) geometry.setAttribute(key, value)
  const changes = aprons.get(source)
  if (changes) aprons.set(geometry, changes)
  geometry.setIndex(source.index)
  geometry.boundingSphere = source.boundingSphere
  geometry.boundingBox = source.boundingBox
  geometry.setDrawRange(source.drawRange.start, source.drawRange.count)
  const mesh = new T.Mesh(geometry, ground)
  mesh.receiveShadow = true
  return mesh
}

// A phone can retire the source while the destination is still rendering.
// Give this variant independent GPU buffers. Only the index is permanent.
function* chaletVariant(
  source: T.BufferGeometry,
  changes: Float32Array,
  miniature: boolean,
  material?: T.Material,
) {
  const geometry = new T.BufferGeometry()
  for (const [name, attr] of Object.entries(source.attributes)) {
    if (name !== 'normal') geometry.setAttribute(name, attr.clone())
  }
  const p = geometry.attributes.position.array as Float32Array
  for (let i = 0; i < changes.length; i += 3) {
    p[changes[i]] = changes[i + (miniature ? 2 : 1)]
  }
  const rows = p.length / (snowColumns().length * 3)
  const normals = new Float32Array(p.length)
  for (let j = 1; j < rows; j++) {
    if (j % 32 === 0) yield
    normalRow(p, normals, j, j === rows - 1)
  }
  geometry.setAttribute('normal', new T.BufferAttribute(normals, 3))
  geometry.computeBoundingBox()
  geometry.boundingSphere = geometry.boundingBox!.getBoundingSphere(new T.Sphere())
  finishPiste(geometry, rows)
  aprons.set(geometry, changes)
  const mesh = new T.Mesh(geometry, material)
  mesh.receiveShadow = true
  return mesh
}

const driftRadius = 7

// Build a full-resolution tile incrementally while it is outside the view.
export function* buildPiste(
  material: T.Material | undefined,
  start: number,
  end: number,
  items: Prop[],
  miniature = false,
  source?: { geometry: T.BufferGeometry; miniature: boolean; shared?: boolean },
) {
  // Only the apron around Miniature chalets changes the underlying snow.
  // Include chalets just beyond either end so adjacent tiles still meet.
  if (source) {
    const rebuild =
      source.miniature !== miniature &&
      items.some((p) => p.type === 'Lodge' && p.d > start - driftRadius && p.d < end + driftRadius)
    const changes = rebuild && aprons.get(source.geometry)
    if (changes) return yield* chaletVariant(source.geometry, changes, miniature, material)
    if (!rebuild) {
      if (!source.shared) return sharePiste(source.geometry, material)
      const mesh = new T.Mesh(source.geometry, material)
      mesh.receiveShadow = true
      return mesh
    }
  }
  const pisteOffsets = snowColumns()
  const w = pisteOffsets.length
  const rows = (end - start) * 2 + 1
  const count = rows * w
  const points = new Float32Array(count * 3)
  const normals = new Float32Array(points.length)
  const bounds = new T.Box3()
  const lateral = new Float32Array(count)
  const ice = new Float32Array(count)
  const loose = new Float32Array(count)
  const occlusion = new Float32Array(count)
  // Scatter contact shade and drifts only under nearby props. Each row
  // gets the same seven metre neighbourhood on both sides of a tile seam.
  const changes: number[] = []
  const skirts = new Float32Array(w)
  const pillows = new Float32Array(w),
    contacts = new Float32Array(w),
    banks = new Float32Array(w)
  const shaded = items.filter((p) => ['Lodge', 'Rock', 'Spruce', 'Snag', 'Birch'].includes(p.type))
  for (let j = 0; j < rows; j++) {
    if (j && j % 10 === 0) yield
    const d = start + j / 2
    const mid = center(d)
    skirts.fill(0)
    pillows.fill(0)
    contacts.fill(0)
    banks.fill(0)
    for (const p of shaded) {
      const dz = p.d - d
      if (Math.abs(dz) >= driftRadius) continue
      const r = p.type === 'Lodge' ? 4.56 : p.type === 'Rock' ? 1.27 : 1.43
      const r2 = (r * p.scale) ** 2
      const margin = 3.6 * r2 - dz * dz
      if (margin <= 0) continue
      const span = Math.sqrt(margin),
        offset = p.x - mid
      let lo = 0,
        hi = w
      while (lo < hi) {
        const k = (lo + hi) >>> 1
        if (pisteOffsets[k] < offset - span) lo = k + 1
        else hi = k
      }
      for (let i = lo; i < w && pisteOffsets[i] <= offset + span; i++) {
        const x = mid + pisteOffsets[i]
        let pillow = pillows[i],
          contact = contacts[i],
          drifts = banks[i]
        const t = ((x - p.x) ** 2 + dz * dz) / r2
        if (t < 3.6) {
          contact = Math.max(contact, Math.exp(-t * 1.39))
          drifts = Math.max(drifts, 0.26 * p.scale * Math.exp(-t * 0.68))
          if (p.type === 'Lodge') {
            // Measure distance from the walls in chalet space. Keep the
            // apron inside the same margin used to stream adjacent sections.
            const dx = x - p.x,
              dz = p.d - d
            const c = Math.cos(p.yaw),
              s = Math.sin(p.yaw)
            const skirt = Math.max(Math.abs(c * dx - s * dz), Math.abs(s * dx + c * dz)) / p.scale
            if (skirt > 1.5 && skirt < 6) {
              const roll = 0.139 * Math.sin(9 * x + 7 * d) + 0.098 * Math.cos(5 * d - 3 * x)
              const bank = Math.max(0, 1 - ((skirt - 3.68) / 2.18) ** 2)
              skirts[i] = Math.max(skirts[i], (0.536 + roll) * p.scale * bank ** 3)
            }
          }
          if (p.type !== 'Lodge') {
            const lee = 0.5 + 0.5 * Math.cos(2.2 * (x - p.x) + 0.73 * (d - p.d))
            const depth = p.type === 'Rock' ? 0.27 : 0.15
            pillow = Math.max(pillow, depth * (0.72 + lee * 0.56) * Math.exp(-t * 1.39))
          }
        }
        pillows[i] = pillow
        contacts[i] = contact
        banks[i] = drifts
      }
    }
    for (let i = 0; i < w; i++) {
      const u = pisteOffsets[i],
        x = mid + u
      const k = j * w + i
      const lane = inPrism ? routeDistance(x, d) : mountain ? trailGap(mountain, u, d) : Math.abs(u)
      const edge = Math.min(1, Math.max(0, (lane - 6) * 0.41))
      const roughness =
        0.12 * Math.sin(x * 2 + d) * Math.cos(1.76 * d - x * 0.83) +
        0.14 * Math.sin(x * 0.82 + 0.38 * d)
      const depth = powderDepth(x, d, u, lane)
      const frozen = surfaceIce(x, d, depth)
      points[3 * k] = x
      const bed = height(x, d, u, lane) + banks[i] * edge
      const relief = roughness * edge * edge * 0.54 * (1 - frozen)
      const cover = blanket(depth)
      const base = bed + pillows[i] + relief + cover
      points[3 * k + 1] = base
      if (skirts[i] > pillows[i]) {
        const drift = bed + skirts[i] + relief + cover
        changes.push(3 * k + 1, base, drift)
        if (miniature) points[3 * k + 1] = drift
      }
      points[3 * k + 2] = -d
      ice[k] = frozen
      loose[k] = depth
      occlusion[k] = 1 - 0.87 * contacts[i] - 0.1 * edge - (inPrism ? 0.62 * frozen : 0)
      lateral[k] = u
      const y = points[3 * k + 1]
      bounds.min.y = Math.min(bounds.min.y, y)
      bounds.max.y = Math.max(bounds.max.y, y)
    }
    bounds.min.x = Math.min(bounds.min.x, points[j * w * 3])
    bounds.max.x = Math.max(bounds.max.x, points[((j + 1) * w - 1) * 3])
    if (j) normalRow(points, normals, j, j === rows - 1)
  }
  const geo = new T.BufferGeometry()
  if (changes.length) aprons.set(geo, new Float32Array(changes))
  bounds.min.z = -end
  bounds.max.z = -start
  geo.boundingBox = bounds
  geo.boundingSphere = bounds.getBoundingSphere(new T.Sphere())
  geo.setAttribute('normal', new T.BufferAttribute(normals, 3))
  geo.setAttribute('position', new T.BufferAttribute(points, 3))
  geo.setAttribute('ice', new T.BufferAttribute(ice, 1))
  geo.setAttribute('powder', new T.BufferAttribute(loose, 1))
  geo.setAttribute('ao', new T.BufferAttribute(occlusion, 1))
  geo.setAttribute('lateral', new T.BufferAttribute(lateral, 1))
  finishPiste(geo, rows)
  const obj = new T.Mesh(geo, material)
  obj.receiveShadow = true
  return obj
}

export function piste(...args: Parameters<typeof buildPiste>) {
  const builder = buildPiste(...args)
  let step
  do step = builder.next()
  while (!step.done)
  return step.value
}
