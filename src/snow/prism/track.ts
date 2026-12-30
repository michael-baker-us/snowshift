import {
  cameraPosition,
  positionWorld,
  smoothstep,
  interleavedGradientNoise,
  screenCoordinate,
} from 'three/tsl'
import * as T from 'three/webgpu'
import { bypass, chute, finish, gaps, gates, lipWidth, raceHeight } from './route.ts'

type Point = [number, number, number]
const navy: Point = [0.012, 0.035, 0.085]
const white: Point = [0.94, 0.98, 1]
const blue: Point = [0.008, 0.25, 0.84]
const red: Point = [0.94, 0.028, 0.039]
const gold: Point = [1, 0.55, 0.015]

function at(x: number, d: number, rise = 0): Point {
  return [x, raceHeight(x, d) + rise, -d]
}

// Thin flexible course markers, never colliders. Batch each stretch once
// for all views, including the slalom panels and snow dye on the cornice.
function stretch(start: number, end: number) {
  const positions: number[] = [],
    colors: number[] = []
  function quad(a: Point, b: Point, c: Point, d: Point, tint: Point) {
    positions.push(...a, ...b, ...c, ...a, ...c, ...d)
    for (let i = 0; i < 6; i++) colors.push(...tint)
  }
  function pole(x: number, d: number, h: number, w: number, tint: Point) {
    const [, y, z] = at(x, d, -0.26)
    quad([x - w, y, z], [x + w, y, z], [x + w, y + h, z], [x - w, y + h, z], tint)
    quad([x, y, z - w], [x, y, z + w], [x, y + h, z + w], [x, y + h, z - w], tint)
  }
  function flag(x: number, d: number, side: number, tint: Point, high = false) {
    const h = high ? 3.3 : 2.23
    const w = high ? 1.42 : 1.05
    const [, y, z] = at(x, d, h - 0.42)
    const p = (u: number, v: number): Point => [
      x + side * u * w,
      y + v - 0.11 * u,
      z + 0.045 - 0.24 * u,
    ]
    pole(x, d, h, 0.053, tint)
    const outside = x + side * w
    pole(outside, d + 0.24, y + 0.31 - raceHeight(outside, d + 0.24), 0.045, tint)
    quad(p(0, 0), p(1, 0), p(1, -0.68), p(0, -0.68), tint)
    quad(p(0, -0.68), p(1, -0.68), p(1, -0.81), p(0, -0.81), high ? navy : white)
    if (high) {
      for (const a of [0.32, 0.68]) {
        const q = (u: number, v: number): Point => {
          const pt = p(u, v)
          pt[2] += 0.015
          return pt
        }
        quad(q(a, -0.05), q(a + 0.15, -0.34), q(a, -0.63), q(a - 0.15, -0.34), navy)
      }
    }
  }
  for (let d = Math.ceil(start / 28) * 28; d < end && d < finish - 20; d += 28) {
    if (d < 40 || gates.some((g) => Math.abs(d - g) < 12)) continue
    for (const side of [-1, 1]) flag(bypass(d, side) + side * 5, d, side, side < 0 ? blue : red)
  }
  for (const gap of gaps) {
    const { x, lip, length } = gap
    for (const side of [-1, 1]) {
      for (const t of [-62, -30, -2]) {
        const d = lip + t
        if (d >= start && d < end) flag(x + side * lipWidth, d, side, gold, true)
      }
      for (const t of [26, 51]) {
        const d = lip + length + t
        if (d >= start && d < end) flag(x + side * 9, d, side, blue)
      }
    }
    if (gap.crossing) {
      for (let d = lip - 63; d < lip + length + 60; d += 15) {
        if (d < start || d >= end) continue
        for (const side of [-1, 1]) pole(chute(gap, d) + side * 2, d, 1.8, 0.08, [0.01, 0.62, 0.52])
      }
    }
    if (lip < start || lip >= end) continue
    // Broken blue dye marks the takeoff edge and provides scale in flat light.
    for (const d of [lip - 6, lip - 1.5]) {
      for (let u = -lipWidth; u < lipWidth; u += 0.75) {
        const a = x + u
        quad(
          at(a, d, 0.125),
          at(a + 0.72, d, 0.125),
          at(a + 0.72, d + 0.31, 0.125),
          at(a, d + 0.31, 0.125),
          blue,
        )
      }
    }
  }
  for (const d of gates) {
    if (d < start || d >= end) continue
    const top = raceHeight(0, d) + 9
    for (const side of [-1, 1]) {
      const x = side * 10
      pole(x, d, top - raceHeight(x, d) + 0.26, 0.23, navy)
      pole(x, d, 2.25, 0.51, red)
      pole(x, d, 0.65, 0.52, white)
      for (let i = 0; i < 4; i++) {
        const y = top - 3.4 - i * 0.8
        quad(
          [x - 0.24, y, -d + 0.06],
          [x + 0.24, y, -d + 0.06],
          [x + 0.24, y + 0.4, -d + 0.06],
          [x - 0.24, y + 0.4, -d + 0.06],
          white,
        )
      }
    }
  }
  const geometry = new T.BufferGeometry()
  geometry.setAttribute('position', new T.Float32BufferAttribute(positions, 3))
  geometry.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
  geometry.computeVertexNormals()
  return geometry
}

function banner(label: string) {
  const canvas = document.createElement('canvas')
  canvas.width = 1024
  canvas.height = 152
  const g = canvas.getContext('2d')!
  g.fillStyle = '#072846'
  g.fillRect(0, 0, 1024, 152)
  g.fillStyle = '#188dd0'
  g.fillRect(0, 144, 1024, 8)
  for (const side of [-1, 1]) {
    for (let col = 0; col < 6; col++)
      for (let row = 0; row < 4; row++) {
        g.fillStyle = (col + row) % 2 ? '#f7fbff' : '#0a4265'
        g.fillRect(side < 0 ? col * 36 : 988 - col * 36, row * 36, 36, 36)
      }
  }
  g.fillStyle = '#ffffff'
  g.textAlign = 'center'
  g.textBaseline = 'middle'
  g.font = 'italic 900 106px Barlow, sans-serif'
  g.fillText(label, 512, 72, 540)
  const map = new T.CanvasTexture(canvas)
  map.colorSpace = T.SRGBColorSpace
  return new T.MeshBasicMaterial({ map, side: T.DoubleSide })
}

const chunkLength = 112
let chunks: T.BufferGeometry[] | undefined
let signs: T.Material[] | undefined
export function raceTrack(scene: T.Scene) {
  chunks ??= Array.from({ length: Math.floor(finish / chunkLength) + 1 }, (_, i) =>
    stretch(i * chunkLength, (i + 1) * chunkLength),
  )
  signs ??= ['START', 'SPLIT 01', 'SPLIT 02', 'FINISH'].map(banner)
  const material = new T.MeshLambertNodeMaterial({ vertexColors: true, side: T.DoubleSide })
  const distance = positionWorld.sub(cameraPosition).length()
  material.maskNode = smoothstep(3, 5, distance)
    .mul(smoothstep(230, 285, distance).oneMinus())
    .greaterThan(interleavedGradientNoise(screenCoordinate))
  const track = chunks.map((geo) => new T.Mesh(geo, material))
  const boards = gates.map((d, i) => {
    const board = new T.Mesh(new T.PlaneGeometry(20.5, 3.04), signs![i])
    board.position.set(0, raceHeight(0, d) + 7.55, -d + 0.25)
    return board
  })
  scene.add(...track, ...boards)
  return (d: number) => {
    track.forEach(
      (mesh, i) => (mesh.visible = (i + 1) * chunkLength > d - 80 && i * chunkLength < d + 295),
    )
    boards.forEach((mesh, i) => (mesh.visible = gates[i] < d + 295 && gates[i] > d - 80))
  }
}
