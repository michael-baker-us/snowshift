import type * as T from 'three/webgpu'
import {
  cameraPosition,
  interleavedGradientNoise,
  positionWorld,
  screenCoordinate,
  smoothstep,
} from 'three/tsl'
import { outcrop, Surface, type Relief } from '../scenery/crags.ts'
import { raceHeight } from './route.ts'
import { smooth } from '../../shared/math.ts'

// Local glacial cirques, separated by forest and open skyline. Each ice
// tongue has a continuous front, a rounded snow lip and a buried back.
const shelves = [
  // lateral position, centre downhill, half length, exposed height
  [-119, 225, 119, 52],
  [134, 440, 115, 34],
  [102, 782, 158, 64],
  [-117, 930, 126, 46],
  [-93, 1191, 117, 56],
  [123, 1365, 114, 34],
  [115, 1680, 163, 48],
  [-135, 1894, 120, 37],
]
export function glaciers(scene: T.Scene, look: Relief) {
  const { sin, cos, abs, sign } = Math
  const poly = look.style === 'poly'
  const faces = shelves.map(([bank, centre, half, h]) => {
    const body = outcrop(look)
    const section = body.strip()
    const side = sign(bank)
    const n = poly ? 55 : 154
    for (let i = 0; i <= n; i++) {
      const t = (i * 2) / n - 1,
        d = centre + t * half
      const lobe = smooth((1 - abs(t)) / 0.54)
      const wall = bank + side * (8 * sin(d * 0.036) + 3 * cos(d * 0.093))
      const y = raceHeight(wall, d)
      const fold = sin(d * 0.36 + sin(0.068 * d) * 4)
      const joint = fold * fold
      const width = 3.2 * fold + sin(d * 0.97)
      const rise = lobe * (h + 5 * sin(0.071 * d) + 2.1 * fold) - 6
      const crest = rise - lobe * (1.4 + 4 * joint)
      const front = (x: number, z: number, material: Surface, light = 1) =>
        body.vertex([wall + side * x, y + z, d], material, light)
      const shoulder = lobe * (1 - joint * 0.65)
      section([
        front(-9, -32, Surface.Basalt),
        front(-7 + width, crest * 0.24 - 7, Surface.Slate),
        front(width - 3, crest * 0.39 - 3, Surface.Basalt),
        front(width - 4, crest * 0.41 - 1, Surface.Rime),
        front(width - 2, crest * 0.43, Surface.Snow),
        front(width + 4, crest * 0.46, Surface.Snow),
        front(width + 5, crest * 0.47, Surface.Ice, 0.46 + shoulder),
        front(width + 6, crest * 0.72, Surface.Ice, 0.48 + shoulder),
        front(width + 7, crest * 0.9, Surface.Frost, 0.56 + shoulder),
        front(width + 7, crest - 1, Surface.Rime),
        front(width + 7, crest + 0.4, Surface.Snow),
        front(width + 10, crest + 1.6, Surface.Snow),
        front(21, rise + 2, Surface.Snow),
        front(34, rise - 4, Surface.Snow),
        front(52, -35, Surface.Basalt),
      ])
    }
    const mesh = body.mesh()
    mesh.material.maskNode = smoothstep(
      239,
      326,
      positionWorld.sub(cameraPosition).length(),
    ).lessThanEqual(interleavedGradientNoise(screenCoordinate))
    scene.add(mesh)
    return { mesh, centre, half }
  })
  return (d: number) => {
    for (const { mesh, centre, half } of faces) mesh.visible = Math.abs(d - centre) < half + 350
  }
}
