import * as T from 'three/webgpu'
import { attribute, cameraPosition, mix, positionWorld, sin, smoothstep, vec3 } from 'three/tsl'
import { random } from '../../shared/math.ts'
import {
  cant,
  finish,
  gates,
  halfWidth,
  lips,
  pads,
  padLength,
  padHalfWidth,
  raceHeight,
  raceLine,
} from './route.ts'
import type { Air } from '../atmosphere/weather.ts'

type Point = [number, number, number]
const ink: Point = [0.016, 0.012, 0.066]
const steel: Point = [0.11, 0.09, 0.26]
const white: Point = [2.6, 3, 4]
const aqua: Point = [0.04, 1.65, 3.6]
const coral: Point = [3.6, 0.018, 0.54]
const gold: Point = [2.8, 0.64, 0.012]
function at(d: number, u: number, lift: number): Point {
  return [raceLine(d) + u, raceHeight(u, d) + lift, -d]
}

// Bake static track furniture in short stretches. A hundred metres of
// rails, lamps, corner arrows and floating ice use one draw call together.
function stretch(start: number, end: number) {
  const positions: number[] = [],
    colors: number[] = []
  const rand = random(start + 503)
  function quad(a: Point, b: Point, c: Point, e: Point, tint: Point, other = tint) {
    positions.push(...a, ...b, ...c, ...a, ...c, ...e)
    colors.push(...tint, ...tint, ...other, ...tint, ...other, ...other)
  }
  function across(d: number, u: number, bottom: number, w: number, h: number, color: Point) {
    const [x, y, z] = at(d, u, bottom)
    quad([x - w, y, z], [x + w, y, z], [x + w, y + h, z], [x - w, y + h, z], color)
  }
  for (const side of [-1, 1]) {
    const u = side * halfWidth
    const neon = side < 0 ? aqua : coral
    const reflected: Point = side < 0 ? [0.022, 0.19, 0.55] : [0.6, 0.02, 0.2]
    for (let d = start; d < end; d++) {
      const strip = (x: number, y: number, x2: number, y2: number, a: Point, b = a) =>
        quad(
          at(d, u + x * side, y),
          at(d + 1, u + x * side, y),
          at(d + 1, u + x2 * side, y2),
          at(d, u + x2 * side, y2),
          a,
          b,
        )
      strip(0, -1.9, 0, 0.47, ink, reflected)
      strip(0, 0.47, 0, 0.64, neon, white)
      strip(0, 0.64, 0.62, 0.69, neon, ink)
      strip(0.62, 0.69, 0.62, -0.36, steel, ink)
      strip(0.62, -0.36, 0, -1.9, reflected, ink)
      if (d % 4 === 0) strip(-0.025, 0.17, -0.025, 0.35, white)
      if (d % 12 === 0) {
        across(d, u, 0.16, 0.23, 1.52, ink)
        across(d - 0.02, u, 0.51, 0.09, 1.04, neon)
        across(d - 0.04, u, 1.47, 0.13, 0.15, white)
      }
      if (d % 18 === 0 && side * cant(d) > 0.145) {
        const [cx, cy, z] = at(d, u + side * 0.9, 2.28)
        across(d, u + side * 0.9, 1.02, 2.12, 2.52, ink)
        const p = (x: number, y: number): Point => [cx - side * x, cy + y, z + 0.04]
        for (const x of [-1.35, -0.12, 1.11])
          for (const k of [-1, 1])
            quad(
              p(x - 0.53, k * 0.93),
              p(x + 0.09, k * 0.93),
              p(x + 0.69, 0),
              p(x + 0.07, 0),
              gold,
              white,
            )
      }
      if (d % 17 === 0) {
        // Asymmetric, double-ended crystal floes at different depths
        // give the empty sky parallax on the way down.
        const r = 1.5 + rand() ** 2 * 11
        const [x, y, z] = at(d, side * (22 + r + rand() * 75), rand() * 55 - 36)
        const top: Point = [x + r * 0.32, y + r * (1.1 + rand() * 2), z]
        const tip: Point = [x - r * 0.25, y - r * 2.1, z]
        const ring = (i: number): Point => [
          x + r * Math.cos((i * Math.PI) / 3),
          y,
          z + r * Math.sin((i * Math.PI) / 3),
        ]
        for (let i = 0; i < 6; i++) {
          const a = ring(i),
            b = ring(i + 1)
          const c = i === 1 ? reflected : i === 0 ? steel : ink
          positions.push(...a, ...b, ...top, ...a, ...b, ...tip)
          colors.push(...c, ...c, ...(i === 0 && r < 6 ? neon : reflected), ...c, ...c, ...ink)
        }
      }
    }
  }

  // Arrow panels sit just above the snow and follow its bank. Their
  // active interval is exactly the interval tested by the simulation.
  for (const [d, lane] of pads) {
    if (d < start || d >= end) continue
    const w = padHalfWidth
    const p = (x: number, y: number, dz = 0): Point => at(d + y, lane + x, 0.22 + dz)
    for (let j = 0; j < padLength; j++) {
      quad(p(-w, j), p(w, j), p(w, j + 1), p(-w, j + 1), ink, [0.19, 0.055, 0.018])
      for (const k of [-1, 1])
        quad(
          p(k * w, j, 0.02),
          p(k * (w - 0.21), j, 0.02),
          p(k * (w - 0.21), j + 1, 0.02),
          p(k * w, j + 1, 0.02),
          gold,
        )
    }
    for (const j of [0.45, 3.58, 6.71])
      for (const k of [-1, 1])
        quad(
          p(k * 2.31, j, 0.07),
          p(0, j + 1.34, 0.07),
          p(0, j + 2.55, 0.07),
          p(k * 2.31, j + 1.21, 0.07),
          gold,
          white,
        )
  }
  // A broken halo tunnel before each drop. The open floor leaves both
  // side lanes clear and the alternating bars make acceleration legible.
  for (const lip of lips) {
    for (let j = 0; j < 6; j++) {
      const d = lip - 4 - j * 6
      if (d < start || d >= end) continue
      const [x, y, z] = at(d, 0, 0)
      const ring = (i: number, r: number): Point => {
        const theta = (i * Math.PI) / 24
        return [x + r * Math.cos(theta), y + r * Math.sin(theta), z]
      }
      for (let i = -2; i < 26; i++) {
        if ((i + j) % 6 === 0) continue
        const c = [coral, gold, aqua, white][Math.floor((i + 3 + j * 2) / 6) % 4]
        quad(ring(i, 11.8), ring(i + 1, 11.8), ring(i + 1, 12.5), ring(i, 12.5), c, ink)
        quad(ring(i, 12.5), ring(i + 1, 12.5), ring(i + 1, 13.5), ring(i, 13.5), ink, steel)
      }
    }
  }

  for (const d of gates) {
    if (d < start || d >= end) continue
    const y = raceHeight(0, d)
    for (const k of [-1, 1]) {
      const x = raceLine(d)
      const p = (u: number, h: number): Point => [x + k * u, y + h, -d]
      quad(p(9.9, -4), p(10.97, -4), p(10.97, 9), p(9.9, 9), ink, steel)
      quad(p(9.84, -1), p(10.06, -1), p(10.06, 8), p(9.84, 8), k < 0 ? aqua : coral, white)
      quad(p(10.97, 9), p(7.7, 11.35), p(7.7, 8.53), p(9.9, 6.61), steel, ink)
      quad(p(10, 6.63), p(7.6, 8.56), p(7.6, 8.35), p(10, 6.36), k < 0 ? aqua : coral)
    }
    for (let j = -10; j < 10; j++)
      for (let row = 0; row < 2; row++)
        quad(
          at(d + row, j, 0.22),
          at(d + row, j + 1, 0.22),
          at(d + row + 1, j + 1, 0.22),
          at(d + row + 1, j, 0.22),
          (j + row) % 2 === 0 ? white : ink,
        )
  }
  const geometry = new T.BufferGeometry()
  geometry.setAttribute('position', new T.Float32BufferAttribute(positions, 3))
  geometry.setAttribute('light', new T.Float32BufferAttribute(colors, 3))
  return geometry
}

function banner(label: string) {
  const canvas = document.createElement('canvas')
  canvas.width = 1024
  canvas.height = 192
  const g = canvas.getContext('2d')!
  g.fillStyle = '#120e32'
  g.fillRect(0, 0, 1024, 192)
  const band = g.createLinearGradient(0, 0, 1024, 0)
  band.addColorStop(0, '#39fcff')
  band.addColorStop(0.5, '#ffffff')
  band.addColorStop(1, '#ff4592')
  g.fillStyle = band
  g.fillRect(0, 0, 1024, 10)
  g.fillRect(0, 182, 1024, 10)
  g.textAlign = 'center'
  g.textBaseline = 'middle'
  g.font = 'italic 900 136px Barlow, sans-serif'
  g.fillText(label, 512, 94, 640)
  for (const side of [-1, 1])
    for (let i = 0; i < 4; i++) {
      g.setTransform(side, 0, 0, 1, 512 + side * (400 + 26 * i), 0)
      g.beginPath()
      g.moveTo(0, 42)
      g.lineTo(17, 42)
      g.lineTo(-19, 150)
      g.lineTo(-36, 150)
      g.fill()
    }
  const map = new T.CanvasTexture(canvas)
  map.colorSpace = T.SRGBColorSpace
  return new T.MeshBasicMaterial({ map, side: T.DoubleSide, fog: false })
}

const chunkLength = 112
let chunks: T.BufferGeometry[] | undefined
let signs: T.Material[] | undefined

export function raceTrack(scene: T.Scene, air: Air) {
  chunks ??= Array.from({ length: Math.ceil(finish / chunkLength) + 2 }, (_, i) =>
    stretch((i - 1) * chunkLength, i * chunkLength),
  )
  signs ??= ['START', 'SPLIT 01', 'SPLIT 02', 'FINISH'].map(banner)
  const mat = new T.MeshBasicNodeMaterial({ side: T.DoubleSide, fog: false })
  const color = attribute('light', 'vec3')
  const flow = sin(positionWorld.z.mul(0.39).add(air.clock.mul(6)))
  const fade = smoothstep(154, 292, positionWorld.sub(cameraPosition).length())
  mat.colorNode = mix(color.mul(flow.mul(0.15).add(1)), vec3(0.12, 0.043, 0.25), fade)
  const track = chunks.map((geo) => new T.Mesh(geo, mat))
  const boards = gates.map((d, i) => {
    const board = new T.Mesh(new T.PlaneGeometry(15.6, 2.95), signs![i])
    board.position.set(raceLine(d), raceHeight(0, d) + 9.9, -d + 0.05)
    return board
  })
  scene.add(...track, ...boards)
  return (d: number) => {
    for (let i = 0; i < track.length; i++)
      track[i].visible = i * chunkLength > d - 64 && (i - 1) * chunkLength < d + 280
    for (let i = 0; i < boards.length; i++)
      boards[i].visible = gates[i] < d + 260 && gates[i] > d - 42
  }
}
