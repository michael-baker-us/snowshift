import * as T from 'three/webgpu'
import { inPipe, feature, inPark, parkLength } from '../park.ts'
import { gates } from '../race.ts'
import { height } from '../terrain.ts'

// All painted steel, gate panels and rails share a draw call. Move the
// park window by whole sections, never with the camera.
export function fixtures(scene: T.Scene) {
  const mesh = new T.InstancedMesh(
    new T.BoxGeometry(),
    new T.MeshStandardMaterial({ roughness: 0.44, metalness: 0.19 }),
    600,
  )
  mesh.castShadow = mesh.receiveShadow = true
  mesh.frustumCulled = false
  mesh.count = 0
  scene.add(mesh)
  const part = new T.Object3D(),
    tint = new T.Color()
  function box(
    x: number,
    y: number,
    d: number,
    w: number,
    h: number,
    l: number,
    color: number,
    angle = 0,
  ) {
    part.position.set(x, y, -d)
    part.scale.set(w, h, l)
    part.rotation.x = angle
    part.updateMatrix()
    mesh.setColorAt(mesh.count, tint.setHex(color))
    mesh.setMatrixAt(mesh.count++, part.matrix)
  }
  function posts() {
    if (!gates.length) return
    const markers = [{ x: 0, d: 2, width: 3.6 }, ...gates]
    markers.forEach(({ x, d, width }, i) => {
      const arch = i === 0 || i === gates.length
      const color = arch ? 0x142339 : i % 2 ? 0xfb2716 : 0x0862e2
      const top =
        Math.max(height(x - width, d), height(x + width, d), height(x, d)) + (arch ? 4.3 : 2.35)
      for (const side of [-1, 1]) {
        const px = x + width * side,
          base = height(px, d) - 0.25
        const w = arch ? 0.34 : 0.091
        box(px, (base + top) / 2, d, w, top - base, w, color)
        box(px + side * 0.51, base + 1.72, d, 1.05, 0.81, 0.06, arch ? 0xff5620 : color)
        box(px + side * 0.51, base + 1.68, d - 0.04, 0.68, 0.105, 0.055, 0xffffff)
        box(px + side * 1, base + 1.1, d, 0.064, 2.2, 0.06, color)
      }
      if (arch) {
        box(x, top, d, width * 2 + 0.4, 0.72, 0.47, color)
        for (let n = -3; n <= 3; n++)
          box(x + n * 0.65, top, d - 0.25, 0.36, 0.36, 0.05, n % 2 ? 0xffffff : 0xff5618)
      }
    })
  }
  function park(index: number) {
    const pitch = -Math.atan(0.315)
    for (let i = index - 1; i <= index + 4; i++)
      for (const side of [-1, 1]) {
        const { box: wide, x, start, end, rise } = feature(i, side)
        const d = (start + end) / 2,
          l = (end - start) * Math.hypot(1, 0.315)
        const y = 0.123 + rise - 0.315 * d
        box(x, y - 0.1, d, wide ? 1.48 : 0.24, 0.19, l, 0x1e3249, pitch)
        box(x, y + 0.005, d, wide ? 1.51 : 0.27, 0.047, l, 0xd9e3ef, pitch)
        if (wide) box(x, y - 0.41, d, 1.43, 0.46, l, 0xff5316, pitch)
        else
          for (let p = start + 0.4; p < end; p += 3.5)
            box(x, 0.34 - 0.315 * p, p, 0.14, 0.79, 0.15, 0xff5418)
        for (const p of [start, end])
          box(x, rise - 0.315 * p, p, wide ? 1.5 : 0.25, 0.23, 0.12, 0xff5418)
      }
  }
  let previous = NaN
  return (d: number) => {
    const index = inPark ? Math.floor(d / parkLength) : -Infinity
    if (index === previous) return
    previous = index
    mesh.count = 0
    if (inPipe) {
      const start = Math.max(38, (index - 1) * parkLength)
      const end = (index + 5) * parkLength
      const mid = (start + end) * 0.5
      for (const x of [-10.2, 10.2])
        box(
          x,
          4.86 - 0.315 * mid,
          mid,
          0.28,
          0.04,
          (end - start) * Math.hypot(1, 0.315),
          0x1595eb,
          -Math.atan(0.315),
        )
    } else if (inPark) park(index)
    else posts()
    mesh.visible = mesh.count > 0
    mesh.instanceMatrix.needsUpdate = true
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
  }
}
