import * as T from 'three/webgpu'
import type { GrandPrix } from '../game/grandPrix.ts'
import { racePaint } from '../game/racePaint.ts'
import { marks } from './strait.ts'
import { waveHeight } from './swell.ts'
import type { Cutter } from './navigation.ts'
import { approach } from '../shared/math.ts'

function buoySkin(color: string, finish: boolean) {
  const label = document.createElement('canvas')
  label.width = 512
  label.height = 384
  const c = label.getContext('2d')!
  c.fillStyle = color
  c.fillRect(0, 0, 512, 384)
  c.fillStyle = '#13202a'
  c.fillRect(0, 0, 512, 46)
  c.fillRect(0, 247, 512, 22)
  c.fillRect(0, 308, 512, 76)
  c.fillStyle = '#fffcdb'
  c.fillRect(0, 47, 512, 18)
  c.fillRect(0, 275, 512, 28)
  for (let i = 0; i < 16; i++) {
    if (finish)
      for (let j = 0; j < 3; j++) {
        c.fillStyle = (i + j) % 2 ? '#0b1321' : 'white'
        c.fillRect(i * 32, 76 + 32 * j, 32, 32)
      }
    c.fillStyle = '#fff8d2'
    c.fillRect(i * 32 + 4, 11, 17, 23)
  }
  c.fillStyle = '#091721'
  c.font = 'italic 900 41px Arial'
  c.textAlign = 'center'
  for (const x of [128, 384]) c.fillText(finish ? 'FINISH' : 'WILDLINE', x, 222, 219)
  const map = new T.CanvasTexture(label)
  map.colorSpace = T.SRGBColorSpace
  map.anisotropy = 4
  return new T.MeshStandardMaterial({ map, roughness: 0.37, emissiveMap: map, emissive: 0x666666 })
}

export function regattaView(scene: T.Scene, fleet?: GrandPrix, hull?: T.BufferGeometry) {
  const shell = new T.LatheGeometry(
    [
      [0, -1.5],
      [2.15, -1.4],
      [2.39, 0.47],
      [2.31, 0.92],
      [2.19, 1.12],
      [2.04, 6.97],
      [1.93, 7.43],
      [1.59, 7.76],
      [0, 7.83],
    ].map(([x, y]) => new T.Vector2(x, y)),
    24,
  )
  // Lathe defaults give every profile row equal UV height. Keep the bands
  // and the lettering in proportion to their physical height on the buoy.
  const uv = shell.getAttribute('uv')
  for (let i = 0; i < uv.count; i++) uv.setY(i, (shell.getAttribute('position').getY(i) + 1.5) / 9.33)
  const skins = [buoySkin('#ff4711', false), buoySkin('#ffde08', false), buoySkin('#ffdf00', true)]
  const poles = marks.map((g, i) =>
    [-1, 1].map((side) => {
      const buoy = new T.Mesh(shell, skins[i === marks.length - 1 ? 2 : 0])
      buoy.position.set(g.x + g.width * side, 0, -g.d)
      scene.add(buoy)
      return buoy
    }),
  )
  const boats =
    fleet && hull
      ? fleet.rivals.map((_, i) => {
          const boat = new T.Mesh(hull, racePaint(i, true))
          boat.castShadow = true
          scene.add(boat)
          return boat
        })
      : []
  return (b: Cutter, dt: number) => {
    const target = fleet?.gates.index ?? marks.findIndex((g) => g.d > -b.z)
    for (const [i, pair] of poles.entries())
      for (const buoy of pair) {
        const { x, z } = buoy.position
        buoy.visible = Math.abs(b.z - z) < 510
        if (!buoy.visible) continue
        buoy.material = skins[i === marks.length - 1 ? 2 : i === target ? 1 : 0]
        buoy.position.y = waveHeight(x, z, b.time, b.swell)
        buoy.rotation.z = 0.057 * Math.sin(x + b.time * 1.43)
        buoy.rotation.y = Math.PI * 0.5
      }
    for (const [i, boat] of boats.entries()) {
      const r = fleet!.rivals[i]
      boat.visible = Math.abs(r.d + b.z) < 330 && r.d < 3250
      if (!boat.visible) continue
      const { x, yaw } = r,
        z = -r.d
      const sin = Math.sin(yaw),
        cos = Math.cos(yaw)
      const at = (f: number, a = 0) =>
        waveHeight(x + f * sin + a * cos, z - f * cos + a * sin, b.time, b.swell)
      const bow = at(5),
        stern = at(-5)
      const y = 0.5 * at(0) + 0.25 * (bow + stern) - 0.14
      const pitch = Math.atan((bow - stern) / 10) + 0.036
      const roll = Math.atan((at(0, 2) - at(0, -2)) / 4) * 0.63
      const snap = !dt || b.time < 2 * dt || Math.abs(z - boat.position.z) > 10
      boat.position.set(x, snap ? y : approach(boat.position.y, y, 16, dt), z)
      boat.rotation.set(
        snap ? pitch : approach(boat.rotation.x, pitch, 9, dt),
        -yaw,
        snap ? roll : approach(boat.rotation.z, roll, 7, dt),
        'YXZ',
      )
    }
  }
}
