import * as T from 'three/webgpu'
import {
  cameraPosition,
  interleavedGradientNoise,
  positionWorld,
  screenCoordinate,
  smoothstep,
} from 'three/tsl'
import { cragMaterial, outcrop, Surface, type Relief } from '../scenery/crags.ts'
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

function buildShelves(poly: boolean) {
  const { sin, cos, abs, sign } = Math
  return shelves.map(([bank, centre, half, h]) => {
    const body = outcrop()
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
      const sheet = sin(d * 0.12 + 1.4 * cos(d * 0.034)) + 0.34 * fold
      const ledge = 0.37 + 0.12 * sheet
      const spread = 4 + 2 * sheet + 1.6 * fold
      const frozen = sheet > -0.45
      const width = 3.2 * fold + sin(d * 0.97)
      const rise = lobe * (h + 5 * sin(0.071 * d) + 2.1 * fold) - 6
      const crest = rise - lobe * (1.4 + 4 * joint)
      const front = (x: number, z: number, material: Surface, light = 1) =>
        body.vertex([wall + side * x, y + z, d], material, light)
      const shoulder = lobe * (1 - joint * 0.65)
      section([
        front(-9, -32, Surface.Basalt),
        front(-7 + width, crest * (ledge - 0.1) - 7, Surface.Slate),
        front(width - 3, crest * ledge - 3, Surface.Basalt),
        front(width - 4, crest * ledge - 1, Surface.Rime),
        front(width - 2, crest * ledge, Surface.Snow),
        front(width + spread - 1, crest * ledge, Surface.Snow),
        front(
          width + spread,
          crest * ledge,
          frozen ? Surface.Ice : Surface.Basalt,
          0.46 + shoulder,
        ),
        front(
          width + spread + 0.8 * fold,
          crest * (ledge + 0.19),
          frozen ? Surface.Ice : Surface.Slate,
          0.48 + shoulder,
        ),
        front(
          width + spread + 2,
          crest * 0.9,
          frozen ? Surface.Frost : Surface.Slate,
          0.56 + shoulder,
        ),
        front(width + spread + 2, crest - 1, Surface.Rime),
        front(width + spread + 2, crest + 0.4, Surface.Snow),
        front(width + spread + 5, crest + 1.6, Surface.Snow),
        front(21, rise + 2, Surface.Snow),
        front(34, rise - 4, Surface.Snow),
        front(52, -35, Surface.Basalt),
      ])
    }
    return { geometry: body.geometry(), centre, half }
  })
}

// Only Poly changes the topology. Keep the shared buffers independent of
// the scene's textures, weather, shadow masks and per-frame visibility.
const shelvesByDetail = new Map<boolean, ReturnType<typeof buildShelves>>()

export function glaciers(scene: T.Scene, look: Relief) {
  const poly = look.style === 'poly'
  const shapes = shelvesByDetail.get(poly) ?? buildShelves(poly)
  shelvesByDetail.set(poly, shapes)
  const material = cragMaterial(look)
  material.maskNode = smoothstep(
    239,
    326,
    positionWorld.sub(cameraPosition).length(),
  ).lessThanEqual(interleavedGradientNoise(screenCoordinate))
  const faces = shapes.map(({ geometry, centre, half }) => {
    const mesh = new T.Mesh(geometry, material)
    mesh.receiveShadow = true
    scene.add(mesh)
    return { mesh, centre, half }
  })
  return (d: number) => {
    for (const { mesh, centre, half } of faces) mesh.visible = Math.abs(d - centre) < half + 350
  }
}
