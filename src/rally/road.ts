import * as T from 'three/webgpu'
import {
  bridge,
  channelHeight,
  ground,
  onBridge,
  position,
  roadBed,
  section,
  terrain,
  width,
} from './stage.ts'

const offsets = [
  ...Array.from({ length: 46 }, (_, i) => i * 0.125),
  6,
  6.5,
  7,
  7.5,
  8,
  9,
  10,
  11,
  12,
  14,
  16,
  19,
  23,
  28,
  33,
  39,
  48,
  61,
  79,
  105,
  143,
  198,
  280,
]
const across = [
  ...offsets
    .slice(1)
    .reverse()
    .map((x) => -x),
  ...offsets,
]

function* surface(from: number) {
  // Bake the local contact shadows once, including objects either side of
  // each mesh seam. The moving sun shadow is rendered separately.
  const anchors = terrain
    .flatMap((t) => t.objects)
    .filter((o) => o.s > from - 8 && o.s < from + section + 8 && Math.abs(o.r) < 38)
  const streamStart = Math.max(from, bridge.start)
  const streamEnd = Math.min(from + section, bridge.start + bridge.span * bridge.bays)
  const streamRows = Math.max(0, 1 + (streamEnd - streamStart) * 2)
  const rows = section * 2 + 1
  const count = rows * across.length + streamRows * 13
  const points = new T.BufferAttribute(new Float32Array(count * 3), 3)
  const tex = new T.BufferAttribute(new Float32Array(count * 2), 2)
  const edge = new T.BufferAttribute(new Float32Array(count * 3), 3)
  const cover = new T.BufferAttribute(new Float32Array(count), 1)
  const quads = (rows - 1) * (across.length - 1) + Math.max(0, streamRows - 1) * 12
  const idx = new Uint16Array(quads * 6)
  let vertex = 0,
    index = 0
  function quad(j: number, stride: number) {
    idx[index++] = j
    idx[index++] = j + 1
    idx[index++] = j + stride
    idx[index++] = j + stride
    idx[index++] = j + 1
    idx[index++] = j + stride + 1
  }
  for (let i = 0; i <= section; i += 0.5) {
    const s = from + i
    const near = anchors.filter((o) => Math.abs(o.s - s) < 8)
    for (const r of across) {
      const { x, z } = position(s, r)
      const j = vertex++
      const outside = onBridge(s) && Math.abs(r) > 5.375 && Math.abs(r) < 8
      const y = outside ? channelHeight(s, r) : ground(s, r)
      points.setXYZ(j, x, y, z)
      let ambient = 1
      if (Math.abs(r) > 3 && Math.abs(r) < 45) {
        for (const o of near) {
          const radius = o.kind === 'pine' ? 2.3 : o.radius * 1.52
          const t = Math.max(0, 1 - ((r - o.r) ** 2 + (s - o.s) ** 2) / (radius * radius))
          ambient *= 1 - t * (o.kind === 'pine' ? 0.61 : 0.83)
        }
      }
      cover.setX(j, Math.max(0.17, ambient))
      tex.setXY(j, r, s)
      const { wear, loose } = roadBed(s, r)
      edge.setXYZ(j, Math.abs(r) - width(s), wear, loose)
      const slot = onBridge(s + 0.25) && (r === 5.375 || r === -5.5)
      if (!slot && i < section && r < 280) quad(j, across.length)
    }
    if (i % 6 === 0) yield
  }
  // The deck and stream bed occupy the same road coordinates but need
  // separate vertices. Leave the air below the edge girders open.
  for (let s = streamStart; s <= streamEnd; s += 0.5) {
    if ((s - streamStart) % 6 === 0) yield
    for (let k = 0; k <= 12; k++) {
      const u = k / 12,
        r = 11 * u - 5.5
      const { x, z } = position(s, r)
      const j = vertex++
      points.setXYZ(j, x, channelHeight(s, r), z)
      tex.setXY(j, r, s)
      edge.setXYZ(j, 9, 0, 1)
      cover.setX(j, 0.42)
      if (k < 12 && s < from + section && onBridge(s + 0.25)) quad(j, 13)
    }
  }
  const geo = new T.BufferGeometry()
  geo.setAttribute('position', points)
  geo.setAttribute('uv', tex)
  geo.setAttribute('bed', edge)
  geo.setAttribute('cover', cover)
  geo.setIndex(new T.BufferAttribute(idx.subarray(0, index), 1))
  geo.computeVertexNormals()
  return geo
}

// Build the next 110 m of road a few rows per frame. Crossing the draw
// boundary, starting over or seeking in a replay must never expose a hole.
export function roadWindow(material: T.Material) {
  const root = new T.Group()
  const tiles = terrain.map(({ start }) => {
    let mesh: T.Mesh | undefined
    let build: ReturnType<typeof surface> | undefined
    return (s: number) => {
      const gap = start - s
      const visible = gap >= -235 && gap < 610
      if (gap < -235 - section || gap >= 610 + section) {
        if (mesh) {
          root.remove(mesh)
          mesh.geometry.dispose()
          mesh = undefined
        }
        build = undefined
        return
      }
      if (!mesh) {
        build ??= surface(start)
        let result = build.next()
        while (visible && !result.done) result = build.next()
        if (!result.done) return
        mesh = new T.Mesh(result.value, material)
        mesh.receiveShadow = true
        root.add(mesh)
        build = undefined
      }
      mesh.visible = visible
    }
  })
  return {
    root,
    update(s: number) {
      for (const tile of tiles) tile(s)
    },
  }
}
