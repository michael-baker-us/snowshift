import { mountain, inPrism } from '../terrain/park.ts'
import * as T from 'three/webgpu'
import { random } from '../../shared/math.ts'

// One mesh per species. The ridges and valleys of each folded bough run
// through the snow, the exposed band of needles and the shaded underside.
export function polyPine(winter: boolean, variant = 0) {
  const coastal = mountain === 'crown'
  const rand = random((coastal ? 377 : inPrism ? 539 : 2387) + variant)
  const positions: number[] = []
  const colors: number[] = []
  const tint = new T.Color()
  function face(a: T.Vector3, b: T.Vector3, c: T.Vector3, color: number, light: number) {
    tint.setHex(color).multiplyScalar(light)
    for (const p of [a, b, c]) {
      positions.push(p.x, p.y, p.z)
      colors.push(tint.r, tint.g, tint.b)
    }
  }
  const point = (a: number, radius: number, y: number) =>
    new T.Vector3(radius * Math.sin(a), y, radius * Math.cos(a))
  for (let i = 0; i < 6; i++) {
    const a = (i * Math.PI) / 3,
      b = ((i + 1) * Math.PI) / 3
    const p = point(a, 0.29, -1),
      q = point(b, 0.29, -1)
    const r = point(a, 0.16, 4),
      s = point(b, 0.16, 4)
    face(p, q, r, 0x663b46, 1)
    face(q, s, r, 0x663b46, 1)
  }
  const count = [6, 5, 7][variant] + (coastal ? -2 : inPrism ? 2 : 0)
  const arms = [7, 6, 5][variant]
  const width = [2.57, 2.36, 2.1][variant] * (coastal ? 1.13 : inPrism ? 0.83 : 1)
  const fir = [0x086065, 0x07565f, 0x115171][variant]
  for (let j = 0; j < count; j++) {
    const t = j / (count - 1)
    const low = 1.31 + (coastal ? 1.15 * (1 - t) : 0) + t * 6.04 + rand() * 0.22
    const radius = width * (1 - 0.643 * t)
    const phase = j * 2.4 + variant + rand() * 0.55
    const top = new T.Vector3((rand() - 0.5) * 0.42, low + 3.35 + (1 - t) * 0.04, 0)
    const base = new T.Vector3(0, low + 0.39, 0)
    const tips = Array.from({ length: arms * 2 }, (_, i) => {
      const fold = i % 2
      const a = phase + ((i + 0.23 * rand()) * Math.PI) / arms
      const r = radius * (0.885 + rand() * 0.24 - fold * 0.324)
      const y = low + (fold * 0.22 + (rand() - 0.5) * 0.34) * radius
      const end = point(a, r, y)
      const cap = end.clone().lerp(top, 0.096 + variant * 0.041 + rand() * 0.197)
      cap.y += 0.09
      cap.x *= 1.075
      cap.z *= 1.075
      return { end, cap }
    })
    for (let i = 0; i < tips.length; i++) {
      const a = tips[i],
        b = tips[(i + 1) % tips.length]
      const light = (0.58 + rand() * 0.53) * (0.76 + t * 0.31)
      face(a.end, b.end, a.cap, fir, light * 0.62)
      face(b.end, b.cap, a.cap, fir, light)
      face(a.cap, b.cap, top, winter ? 0xc4effa : 0x278577, light)
      face(b.end, a.end, base, 0x13294b, light)
    }
  }
  const geometry = new T.BufferGeometry()
  geometry.setAttribute('position', new T.Float32BufferAttribute(positions, 3))
  geometry.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
  geometry.computeVertexNormals()
  return geometry
}

// The windshield needs only a narrow row of silhouettes. Draw the folded
// boughs once at reflection scale, without fetching the photographic atlas.
export function pineReflection() {
  const canvas = document.createElement('canvas')
  canvas.width = 256
  canvas.height = 128
  const ctx = canvas.getContext('2d')!
  for (const [x, y] of [
    [30, 21],
    [96, 4],
    [157, 29],
    [218, 13],
  ]) {
    for (let i = 0; i < 5; i++) {
      const w = 11 + 5 * i
      const base = y + 28 + i * 16
      for (const side of [-1, 1]) {
        ctx.fillStyle = side < 0 ? '#8ac8de' : '#123756'
        ctx.beginPath()
        ctx.moveTo(x, base - 38)
        ctx.lineTo(x + w * side, base)
        ctx.lineTo(x, base - 4)
        ctx.fill()
      }
    }
  }
  return new T.CanvasTexture(canvas)
}
