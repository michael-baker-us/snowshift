import * as T from 'three/webgpu'
import { random, smooth } from '../shared/math.ts'

// Repeating headlands with a continuous shoreline. The near ridges pass
// much faster than the volcanic skyline behind them.
export function coast(scene: T.Scene) {
  const rand = random(473)
  const { sin, cos, PI } = Math
  const period = 660
  const k = (2 * PI) / period
  const coastX = (d: number) =>
    64 + 13 * sin(4 * d * k) + 10 * cos(6 * d * k) + 1.6 * sin(24 * d * k)
  const positions: number[] = [],
    colors: number[] = [],
    indices: number[] = []
  function vertex(x: number, y: number, z: number, c: number, light: number) {
    positions.push(x, y, z)
    colors.push(...new T.Color(c).multiplyScalar(light).toArray())
    return positions.length / 3 - 1
  }
  const rows = 400,
    cols = 40
  for (let i = 0; i <= rows; i++) {
    const d = (period * i) / rows,
      a = k * d
    const start = coastX(d)
    for (let j = 0; j <= cols; j++) {
      const depth = j * 0.8 + 0.126 * j * j
      const r = a + depth * 0.003
      const profile = 0.7 + 0.34 * sin(3 * r) + 0.19 * cos(9 * r) + 0.065 * sin(33 * r)
      const ridges =
        11 * sin(depth * 0.082 + a * 3) +
        4 * cos(depth * 0.21 - 13 * a) +
        3 * sin(24 * r + sin(7 * a))
      const h =
        -2.1 +
        Math.min(depth * 0.24, 4.7) +
        smooth((depth - 13) / 44) * (profile * Math.min(depth * 0.71, 86) + ridges)
      const y = h + (rand() - 0.5) * smooth((depth - 9) / 24) * 5
      const shade =
        depth < 16
          ? 0xffdea2
          : y > 45 + 15 * sin(r * 9)
            ? 0x445a5a
            : rand() < 0.7
              ? 0x316143
              : 0x669335
      const at = vertex(start + depth, y, -d, shade, 0.65 + rand() * 0.58)
      if (i && j) indices.push(at - cols - 2, at - 1, at, at - cols - 2, at, at - cols - 1)
    }
  }
  for (let i = 0; i < 182; i++) {
    const d = period * rand()
    const x = coastX(d) + 10.6 + 6 * rand(),
      h = 5 + rand() * 7
    const top = x - 0.24 * h
    const base = vertex(x, 0, -d, 0x412d18, 1)
    vertex(x + 0.46, 0, -d, 0x443423, 1)
    vertex(top + 0.22, h, -d, 0x513c21, 1)
    vertex(top, h, -d, 0x523a1d, 1)
    indices.push(base, base + 1, base + 2, base, base + 2, base + 3)
    for (let j = 0; j < 10; j++) {
      const a = j * 2.4 + i,
        dx = cos(a) * 3.5,
        dz = sin(a) * 3.5
      const l = vertex(top, h, -d, 0x1d431f, 1)
      vertex(top + dx * 0.55 + dz * 0.17, h + 0.8, -d + dz * 0.55 - dx * 0.17, 0x356635, 1)
      vertex(top + dx * 0.55 - dz * 0.17, h + 0.94, -d + dz * 0.55 + dx * 0.17, 0x557622, 1)
      vertex(top + dx, h + rand() * 3 - 2.5, -d + dz, 0x63903e, 1)
      indices.push(l, l + 1, l + 2, l + 1, l + 3, l + 2)
    }
  }
  const geo = new T.BufferGeometry()
  geo.setAttribute('position', new T.Float32BufferAttribute(positions, 3))
  geo.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
  geo.setIndex(indices)
  geo.computeVertexNormals()
  const beach = new T.Mesh(
    geo,
    new T.MeshStandardMaterial({ vertexColors: true, side: T.DoubleSide, flatShading: true }),
  )
  const other = beach.clone()
  const horizon = new T.Mesh(
    new T.PlaneGeometry(3500, 3500),
    new T.MeshBasicMaterial({ color: 0x21697e }),
  )
  horizon.rotation.x = -PI / 2
  scene.add(beach, other, horizon)
  return (d: number) => {
    beach.position.z = -Math.floor((d - 80) / period) * period
    other.position.z = beach.position.z - period
    horizon.position.set(0, -1.4, -d)
  }
}
