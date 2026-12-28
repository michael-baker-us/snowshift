import { timber } from '../game/grandPrix.ts'
import * as T from 'three/webgpu'
import { mix, positionLocal, positionWorld, texture, uv, vec2, vec3 } from 'three/tsl'
import type { Atmosphere } from '../sea/sky.ts'
import oxideURL from '../assets/rally/oxide.jpg'
import {
  ground,
  position,
  notes,
  finish,
  bridge,
  onBridge,
  gates,
  section,
  terrain,
  racing,
  width,
} from './stage.ts'

export function graphic(w: number, h: number, draw: (c: CanvasRenderingContext2D) => void) {
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  draw(canvas.getContext('2d')!)
  const texture = new T.CanvasTexture(canvas)
  texture.colorSpace = T.SRGBColorSpace
  texture.anisotropy = 8
  return texture
}
export async function signage(time: Atmosphere['time']) {
  const orange = '#ff541a',
    dark = '#111f29'
  // Physical-scale surface wear stays continuous over the instanced
  // beams regardless of their length and orientation.
  const rust = await new T.TextureLoader().loadAsync(oxideURL)
  rust.wrapS = rust.wrapT = T.RepeatWrapping
  rust.colorSpace = T.SRGBColorSpace
  const coord = vec2(
    positionWorld.x.add(positionWorld.z.mul(0.89)),
    positionWorld.y.add(positionWorld.z.mul(0.11)),
  )
  const patina = texture(rust, coord.mul(0.28)).rgb
  const chips = texture(rust, coord.mul(1.74)).r
  const steel = new T.MeshStandardNodeMaterial({ metalness: 0.42, roughness: 0.53 })
  steel.colorNode = vec3(0.29, 0.31, 0.32).mul(chips.mul(1.9).add(0.54))
  const oxide = new T.MeshStandardNodeMaterial({ metalness: 0.28 })
  oxide.colorNode = mix(vec3(0.31, 0.052, 0.017), patina.mul(1.37), 0.78).mul(chips.mul(2.1).add(0.58))
  oxide.roughnessNode = chips.mul(0.64).add(0.43)
  const bolt = new T.MeshStandardMaterial({ color: 0x94837a, metalness: 0.54, roughness: 0.37 })
  const post = new T.MeshStandardMaterial({ color: 0xf7edd5 })
  const red = new T.MeshStandardMaterial({ color: 0xe8410c })
  const black = new T.MeshStandardMaterial({ color: 0x131e26 })
  const box = new T.BoxGeometry()
  const face = new T.PlaneGeometry()
  const panels = new Set<T.Material>()
  function sign(w: number, h: number, draw: (c: CanvasRenderingContext2D) => void) {
    const print = texture(graphic(w, h, draw))
    const material = new T.MeshStandardNodeMaterial({ side: T.DoubleSide, roughness: 0.76 })
    material.colorNode = print.rgb.mul(chips.mul(0.45).add(0.92))
    material.emissiveNode = print.rgb.mul(0.21)
    panels.add(material)
    return material
  }
  const arrows = [-1, 1].map((side) =>
    sign(256, 192, (c) => {
      c.fillStyle = '#ffb710'
      c.fillRect(0, 0, 256, 192)
      c.strokeStyle = '#262315'
      c.lineWidth = 6
      c.strokeRect(5, 5, 246, 182)
      c.translate(128, 96)
      c.scale(side, 1)
      c.fillStyle = dark
      c.beginPath()
      c.moveTo(-93, -96)
      c.lineTo(9, -96)
      c.lineTo(105, 0)
      c.lineTo(9, 96)
      c.lineTo(-93, 96)
      c.lineTo(3, 0)
      c.fill()
      for (const y of [-69, 69]) {
        c.fillStyle = '#757675'
        c.beginPath()
        c.arc(0, y, 4, 0, Math.PI * 2)
        c.fill()
      }
    }),
  )
  const flags = [-1, 1].map((side) =>
    sign(128, 768, (c) => {
      if (side === -1) {
        c.translate(128, 0)
        c.scale(-1, 1)
      }
      c.fillStyle = orange
      c.fillRect(0, 0, 128, 768)
      c.fillStyle = '#b42b0c'
      c.fillRect(0, 0, 6, 768)
      c.fillRect(123, 0, 5, 768)
      for (let i = 0; i < 768; i += 11) c.fillRect(11, i, 2, 7)
      c.rotate(-Math.PI / 2)
      c.fillStyle = 'white'
      c.font = 'italic 1000 86px Arial'
      c.fillText('WILDLINE', -722, 95)
      c.fillStyle = dark
      c.fillRect(-174, 0, 174, 128)
      c.fillStyle = 'white'
      c.fillText('//', -148, 96)
    }),
  )
  const banner = (word: string) =>
    sign(1536, 192, (c) => {
      c.fillStyle = dark
      c.fillRect(0, 0, 1536, 192)
      c.fillStyle = orange
      c.fillRect(0, 0, 18, 192)
      c.fillRect(1518, 0, 18, 192)
      c.fillStyle = 'white'
      c.font = 'italic 1000 121px Arial'
      c.textAlign = 'center'
      c.fillText(word, 768, 139)
      for (const x of [46, 1302])
        for (let i = 0; i < 4; i++)
          for (let j = 0; j < 3; j++) if ((i + j) % 2) c.fillRect(x + i * 47, 25 + j * 47, 47, 47)
    })
  const tape = sign(256, 16, (c) => {
    c.fillStyle = '#fff7dc'
    c.fillRect(0, 0, 256, 16)
    c.fillStyle = '#ed370b'
    for (let j = 0; j < 256; j += 64) c.fillRect(j, 0, 32, 16)
  })
  // Keep the pole edge fixed while the free edge billows. Tape has a
  // second fixed end, with a slight dip between the two pins.
  const cloth = new T.PlaneGeometry(1, 1, 8, 18)
  const ribbon = new T.PlaneGeometry(1, 1, 12, 1)
  const wind = positionLocal.z.mul(0.46).add(positionLocal.y.mul(4.4)).sub(time.mul(4))
  const free = uv().x
  const ripple = wind.add(free.mul(5.4)).sin().mul(0.121).add(wind.mul(1.7).sin().mul(0.065))
  for (const flag of flags)
    flag.positionNode = positionLocal.add(vec3(0.27, 0, 1).mul(free).mul(ripple))
  const bow = uv().x.mul(Math.PI).sin()
  tape.positionNode = positionLocal.add(
    vec3(wind.sin().mul(0.095), wind.cos().mul(0.028).sub(0.096), 0).mul(bow),
  )
  const banners = [banner(racing ? 'TIMBERLINE' : 'COPPER RIDGE'), banner('SPLIT'), banner('FINISH')]
  return terrain.map((t) => {
    const group = new T.Group(),
      dummy = new T.Object3D()
    const batches = new Map<T.Material, T.Matrix4[]>()
    function add(
      mat: T.Material,
      s: number,
      r: number,
      y: number,
      w: number,
      h: number,
      d = 1,
      yaw = 0,
      pitch = 0,
    ) {
      const p = position(s, r)
      dummy.position.set(p.x, ground(s, r) + y, p.z)
      dummy.rotation.set(pitch, -p.a + yaw, 0, 'YXZ')
      dummy.scale.set(w, h, d)
      dummy.updateMatrix()
      if (!batches.has(mat)) batches.set(mat, [])
      batches.get(mat)!.push(dummy.matrix.clone())
    }
    const contains = (s: number) => s >= t.start && s < t.start + section
    for (const side of [-1, 1]) {
      for (let s = t.start + 5; s < t.start + section; s += 22) {
        if (onBridge(s)) continue
        const r = (width(s) + 0.51) * side
        add(post, s, r, 0.34, 0.15, 0.91, 0.15)
        add(black, s, r, 0.667, 0.158, 0.15, 0.154)
        add(red, s, r, 0.68, 0.127, 0.078, 0.166)
      }
      // A bolted through-truss crosses the cut just after the first split.
      // Sample both bearings of each beam to follow the grade on the span.
      for (let j = 0; !racing && j <= bridge.bays; j++) {
        const s = bridge.start + j * bridge.span
        if (!contains(s)) continue
        const r = 5.21 * side
        add(oxide, s, r, 2.77, 0.29, 6.45, 0.39)
        add(steel, s, r, 0.195, 0.53, 0.64, 0.69)
        add(oxide, s, r, 5.58, 0.35, 0.9, 1.11)
        for (const z of [-0.22, 0.22]) {
          add(oxide, s + z, r, 2.74, 0.418, 6.36, 0.057)
          for (const y of [0.48, 0.99, 5.32, 5.73])
            add(bolt, s + z, r - side * 0.204, y, 0.069, 0.074, 0.074)
        }
        if (j === 0 || j === bridge.bays) {
          add(post, s, r, 1.94, 0.55, 1.94, 0.58)
          for (let k = 0; k < 5; k++) add(black, s, r, 1.16 + 0.384 * k, 0.571, 0.178, 0.619)
        }
        if (side === 1) {
          add(oxide, s, 0, 5.86, 10.68, 0.34, 0.32)
          for (const y of [5.671, 6.046]) add(oxide, s, 0, y, 10.69, 0.052, 0.54)
          for (let k = -4; k <= 4; k++) add(oxide, s, k, 5.86, 0.062, 0.342, 0.48)
        }
        // Edge girders, crossmembers and paired concrete footings.
        if (side === 1) {
          add(oxide, s, 0, -0.64, 10.92, 0.39, 0.44)
          if (j === 0 || j === bridge.bays) add(steel, s, 0, -2.65, 11.02, 4.48, 0.62)
        }
        if (j === 2 || j === 6) {
          add(steel, s, r, -7.69, 1.11, 15.1, 1.46)
          add(oxide, s, r, -1.04, 1.48, 0.38, 1.86)
        }
        if (j === bridge.bays) continue
        const mid = s + bridge.span * 0.5
        const rise = ground(s + bridge.span, r) - ground(s, r)
        const offset = ground(s, r) + rise * 0.5 - ground(mid, r)
        const pitch = Math.atan2(rise, bridge.span)
        add(oxide, mid, r, -0.38 + offset, 0.62, 0.89, 6.29, 0, pitch)
        add(steel, mid, r, -0.846 + offset, 0.73, 0.086, 6.32, 0, pitch)
        add(oxide, mid, r, 5.84 + offset, 0.27, 0.36, 6.12, 0, pitch)
        add(oxide, mid, r, 0.23 + offset, 0.27, 0.35, 6.12, 0, pitch)
        for (const y of [0.65, 0.83])
          add(steel, mid, r - side * 0.21, y + offset, 0.12, 0.17, 6.14, 0, pitch)
        const dy = rise + (j % 2 ? 5.53 : -5.53)
        add(
          oxide,
          mid,
          r,
          3.06 + offset,
          0.21,
          0.27,
          Math.hypot(bridge.span, dy),
          0,
          Math.atan2(dy, bridge.span),
        )
        for (const dz of [-0.119, 0.119]) {
          add(
            oxide,
            mid + dz * Math.sin(Math.atan2(dy, bridge.span)),
            r,
            3.06 + offset + dz * Math.cos(Math.atan2(dy, bridge.span)),
            0.285,
            0.045,
            Math.hypot(bridge.span, dy),
            0,
            Math.atan2(dy, bridge.span),
          )
        }
        add(steel, mid, 0, 5.77 + offset, 0.099, 0.14, 12.04, side * 1.049, Math.atan2(rise, 12))
      }
      for (const note of notes) {
        for (let j = 0; j < 5; j++) {
          const s = note.start + note.length * (0.23 + 0.155 * j)
          if (!contains(s) || Math.sign(note.delta) === side) continue
          const r = side * (width(s) + 1.28)
          add(steel, s, r, 0.755, 0.096, 1.68, 0.09)
          add(steel, s, r, 1.33, 1.39, 1.04, 0.087, -side * 0.38)
          add(arrows[side < 0 ? 1 : 0], s - 0.064, r - side * 0.024, 1.33, 1.35, 1, 1, -side * 0.38)
        }
      }
      // A flexible pair of timing flags marks every crossing between gantries.
      if (racing && t.start > 0 && t.start < finish && !gates.includes(t.start)) {
        const r = side * timber.width
        add(steel, t.start, r, 1.92, 0.075, 4.36, 0.075)
        const outer = r + side * 0.42
        add(
          flags[side === 1 ? 1 : 0],
          t.start,
          outer,
          ground(t.start, r) + 2.31 - ground(t.start, outer),
          0.84,
          3.6,
          1,
          side === 1 ? -0.1 : Math.PI + 0.1,
        )
      }
      for (const point of gates) {
        if (contains(point)) {
          const top = 4.3 + ground(point, 0)
          const r = side * 5.44
          add(black, point, r, (top - ground(point, r)) * 0.5, 0.51, top - ground(point, r) + 0.8, 0.51)
          add(red, point, r, 1.34, 0.545, 2.92, 0.545)
          add(steel, point, r, 0.146, 0.89, 0.48, 0.89)
          for (const y of [0.42, 2.54, 2.98, 3.57]) add(black, point, r, y, 0.592, 0.096, 0.612)
          if (side === 1) {
            for (const y of [3.75, 5.26]) add(steel, point, 0, y, 11.52, 0.091, 0.55)
            for (let k = -5; k <= 5; k++)
              for (const y of [3.87, 5.08]) add(bolt, point - 0.3, k, y, 0.056, 0.056, 0.046)
            add(black, point, 0, 4.5, 11.38, 1.44, 0.52)
            add(
              banners[point === gates[0] ? 0 : point === finish ? 2 : 1],
              point - 0.28,
              0,
              4.48,
              11.35,
              1.42,
            )
          }
        }
        for (let j = -2; j <= 3; j++) {
          const s = point + j * 7
          if (!j || !contains(s)) continue
          add(steel, s, side * 5.93, 1.91, 0.056, 4.14, 0.056)
          const flagR = side * 6.28
          add(
            flags[side === 1 ? 1 : 0],
            s,
            flagR,
            ground(s, side * 5.93) + 2.04 - ground(s, flagR),
            0.72,
            3.82,
            1,
            side === 1 ? -0.16 : Math.PI + 0.16,
          )
        }
        for (let j = -4; j <= 8; j++) {
          const s = point + j * 4
          if (!contains(s)) continue
          add(steel, s, side * 5.11, 0.43, 0.064, 1.22, 0.064)
          if (j === 8) continue
          const r = side * 5.11
          const pin = (a: number) => {
            const p = position(a, r)
            return new T.Vector3(p.x, ground(a, r) + 0.89, p.z)
          }
          const start = pin(s),
            end = pin(s + 4)
          const along = end.clone().sub(start)
          const up = new T.Vector3(0, 0.113, 0)
          const across = along.clone().cross(up).normalize()
          const strip = new T.Matrix4().makeBasis(along, up, across).setPosition(start.lerp(end, 0.5))
          if (!batches.has(tape)) batches.set(tape, [])
          batches.get(tape)!.push(strip)
        }
      }
    }
    for (const [mat, list] of batches) {
      const geo = flags.some((f) => f === mat)
        ? cloth
        : mat === tape
          ? ribbon
          : panels.has(mat)
            ? face
            : box
      const mesh = new T.InstancedMesh(geo, mat, list.length)
      list.forEach((m, i) => mesh.setMatrixAt(i, m))
      mesh.castShadow = true
      mesh.receiveShadow = true
      group.add(mesh)
    }
    return group
  })
}
