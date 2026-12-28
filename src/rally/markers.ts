import * as T from 'three/webgpu'
import { positionLocal, uv, vec3 } from 'three/tsl'
import type { Atmosphere } from '../sea/sky.ts'
import { fallLine, trailWidth, crest } from './plunge.ts'
import { ground, section } from './stage.ts'
import { graphic } from './signs.ts'

// Flexible route markers highlight the through line. A pair of tall orange
// pennants marks each lip, leaving the rest of the slope open to shortcuts.
export function markers(time: Atmosphere['time']) {
  const stake = new T.CylinderGeometry(0.036, 0.054, 1, 7)
  const post = new T.MeshStandardMaterial({ color: 0x222a32 })
  const tape = new T.MeshStandardMaterial({ color: 0xff5917, emissive: 0x762200 })
  const flag = new T.PlaneGeometry(0.88, 3.22, 4, 12)
  const cloth = new T.MeshLambertNodeMaterial({
    side: T.DoubleSide,
    map: graphic(128, 512, (c) => {
      c.fillStyle = '#ff5116'
      c.fillRect(0, 0, 128, 512)
      c.fillStyle = '#14202c'
      c.fillRect(0, 0, 128, 67)
      c.fillStyle = '#fff'
      for (let i = 0; i < 3; i++) {
        const y = 15 + i * 36
        c.beginPath()
        c.moveTo(14, y)
        c.lineTo(64, y + 24)
        c.lineTo(114, y)
        c.lineTo(114, y + 22)
        c.lineTo(64, y + 46)
        c.lineTo(14, y + 22)
        c.fill()
      }
      c.translate(90, 476)
      c.rotate(-Math.PI / 2)
      c.font = 'italic 900 62px Arial'
      c.fillText('WILDLINE', 0, 0, 312)
    }),
  })
  const ripple = positionLocal.y.mul(3.4).add(time.mul(4.2)).add(uv().x.mul(2.5))
  cloth.positionNode = positionLocal.add(vec3(0, 0, ripple.sin().mul(0.12).mul(uv().x)))
  return (start: number) => {
    const group = new T.Group()
    const poles = new T.InstancedMesh(stake, post, 18)
    const tips = new T.InstancedMesh(stake, tape, 18)
    const flags = new T.InstancedMesh(flag, cloth, 4)
    for (const mesh of [poles, tips, flags]) {
      mesh.count = 0
      mesh.castShadow = true
      mesh.layers.enable(1)
      group.add(mesh)
    }
    const m = new T.Matrix4()
    function pair(s: number, tall: boolean) {
      for (const side of [-1, 1]) {
        const r = fallLine(s) + side * (trailWidth(s) + 0.27)
        const y = ground(s, r)
        const h = tall ? 4.5 : 1.12
        poles.setMatrixAt(
          poles.count++,
          m.makeScale(1, h + 0.35, 1).setPosition(r, y + (h - 0.35) * 0.5, -s),
        )
        tips.setMatrixAt(
          tips.count++,
          m.makeScale(1.5, tall ? 0.16 : 0.44, 1.5).setPosition(r, y + h - 0.15, -s),
        )
        if (tall) flags.setMatrixAt(flags.count++, m.makeTranslation(r + 0.44 * side, y + 2.65, -s))
      }
    }
    for (let d = 0; d < section; d += 22) {
      const s = start + d + 11
      if (Math.abs(s - crest(s)) > 10) pair(s, false)
    }
    const lip = crest(start + section / 2)
    if (lip >= start && lip < start + section) pair(lip, true)
    if (start === 0) pair(22, true)
    return group
  }
}
