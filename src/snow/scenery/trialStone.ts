import * as T from 'three/webgpu'
import { random } from '../../shared/math.ts'
import { rockTops } from '../terrain/course.ts'

// A cut gemstone for Poly and a wool core with a rolled snow cap for
// Miniature. Match the Blender rocks' height, footprint and cover channel.
export function trialStone(variant: number, felt: boolean) {
  const rand = random(3821 + variant * 93)
  const n = felt ? 16 : 6 + variant
  const top = rockTops[variant]
  const points: number[] = [],
    colors: number[] = [],
    indices: number[] = []
  const profile = Array.from({ length: n }, (_, i) => {
    const a = ((i + rand() * 0.25) * Math.PI * 2) / n
    return { x: Math.cos(a), z: Math.sin(a), r: 0.86 + rand() * 0.17, y: rand() - 0.5 }
  })
  function ring(height: number, radius: number, cover: number) {
    const start = points.length / 3
    for (let i = 0; i < (radius ? n : 1); i++) {
      const { x, z, r, y } = profile[i]
      const width = radius * (r + (felt ? 0 : 0.19 * (rand() - 0.5)))
      const tilt = x * (variant - 1) * 0.12 + z * 0.08 + y * (felt ? 0.09 : 0.32)
      const elevation = top * (height + tilt * Math.min(radius, 0.72, 3.5 * (1 - height)))
      points.push(x * width + height * 0.12, elevation, z * width * (variant === 1 ? 0.89 : 1))
      colors.push(cover, 0.36 + height * 0.52, 0.6)
    }
    if (!start) return
    for (let i = 0; i < n; i++) {
      const a = start + i,
        b = start + ((i + 1) % n)
      if (start === 1) indices.push(a, b, 0)
      else if (!radius) indices.push(a - n, start, b - n)
      else indices.push(a - n, a, b - n, a, b, b - n)
    }
  }
  ring(-0.62, 0, 0)
  ring(-0.26, 0.91, 0)
  ring(0.21, 1, 0)
  if (felt) {
    ring(0.45, 0.94, 0)
    ring(0.5, 0.91, 0.06)
    ring(0.495, 0.975, 0.82)
    ring(0.6, 0.99, 1)
    ring(0.77, 0.81, 1)
    ring(0.94, 0.48, 1)
  } else {
    ring(0.7, 0.7, 0.24)
  }
  ring(1, 0, 1)
  const geometry = new T.BufferGeometry()
  geometry.setAttribute('position', new T.Float32BufferAttribute(points, 3))
  geometry.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  return geometry
}
