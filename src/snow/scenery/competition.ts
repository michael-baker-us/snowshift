import { pigment } from './pigment.ts'
import { bannerHeight, bannerCenter, bannerScale, feltPole, sleeveInset } from './felt.ts'
import type { ArtStyle } from '../../shared/art.ts'
import { gateLean, type GateHinge } from './hinge.ts'
import type { Air } from '../atmosphere/weather.ts'
import type { Sled } from '../physics.ts'
import {
  vec2,
  mix,
  vec3,
  smoothstep,
  uv,
  normalFlat,
  positionLocal,
  positionGeometry,
  attribute,
  sin,
  texture,
} from 'three/tsl'
import * as T from 'three/webgpu'
import { inPipe, feature, inPark, parkLength } from '../park.ts'
import { gates } from '../race.ts'
import { height } from '../terrain.ts'

// All painted steel, gate panels and rails share a draw call. Move the
// park window by whole sections, never with the camera.
export function fixtures(
  scene: T.Scene,
  air: Air,
  style: ArtStyle,
  detail: T.Texture,
  gateMask: T.Node<'bool'>,
) {
  const styled = style !== 'original'
  const felt = style === 'miniature'
  const paint = new T.MeshStandardNodeMaterial({ roughness: 0.44, metalness: 0.19 })
  if (gates.length) paint.maskNode = gateMask
  if (styled && !gates.length) {
    paint.colorNode = pigment(style, detail, vec3(1))
    paint.roughness = felt ? 0.61 : 0.83
    paint.metalness = 0.03
  }
  if (styled && gates.length) {
    // Round the catchlight across each pole without splitting the instance batch.
    const line = smoothstep(0.038, 0.19, uv().x.sub(0.17).abs()).oneMinus()
    const tooth = texture(detail, uv().mul(3.4)).r
    paint.colorNode = vec3(tooth.mul(0.3).add(0.75))
    paint.emissiveNode = vec3(1, 0.64, 0.32).mul(air.sun).mul(line.mul(0.24).add(0.021))
    if (felt) {
      const nap = texture(detail, uv().mul(vec2(0.089, 1.79)))
      const grain = nap.a.mul(0.85).add(nap.g.mul(0.52)).add(0.27)
      const edge = smoothstep(0.17, 0.505, positionGeometry.x.negate())
      const frost = smoothstep(0.994, 1, uv().y.add(nap.a.mul(0.007)))
      paint.colorNode = vec3(grain.mul(0.866))
      paint.emissiveNode = vec3(1, 0.464, 0.32)
        .mul(air.sun)
        .mul(grain)
        .mul(edge.pow(3.6).mul(1.386).add(frost.mul(1.07)).add(0.021))
    }
  }
  const geometry = felt && gates.length ? feltPole() : new T.BoxGeometry()
  const mesh = new T.InstancedMesh(geometry, paint, 600)
  mesh.castShadow = mesh.receiveShadow = true
  mesh.frustumCulled = false
  mesh.count = 0
  scene.add(mesh)
  const part = new T.Object3D(),
    tint = new T.Color()
  function box(
    x: number,
    y: number,
    d: number,
    w: number,
    h: number,
    l: number,
    color: number,
    angle = 0,
  ) {
    part.position.set(x, y, -d)
    part.scale.set(w, h, l)
    part.rotation.set(angle, 0, 0)
    part.updateMatrix()
    mesh.setColorAt(mesh.count, tint.setHex(color))
    mesh.setMatrixAt(mesh.count++, part.matrix)
  }
  // Race gates move on their own spring hinges. Keep the cloth between
  // the two posts as both flex away from the passing rider.
  const hinged: (GateHinge & {
    x: number
    d: number
    y: number
    side: number
    height: number
    index: number
    panel: number
  })[] = []
  let banners: T.InstancedMesh | undefined
  function flex(s: Sled, dt: number) {
    if (!banners) return
    const tension = banners.geometry.getAttribute('gust')
    let changed = false
    for (const gate of hinged) {
      const { x, y, d, side, index, panel, height } = gate
      const gap = d - s.d
      if (Math.abs(gap) > 70 && !gate.angle) continue
      const wind = air.flow.at(x, d, 1.7)
      const separation = Math.abs(s.x - x - side * 0.5)
      const rush = gateLean(gate, s, gap, separation, s.y - y, dt)
      tension.setXYZ(panel, wind, rush, x + d)
      const lean = gate.angle - 0.14 * rush
      const tilt = -side * ((felt ? 0.012 : 0.031) + Math.min(0.05, Math.abs(wind) * 0.006))
      const place = (i: number, cx: number, cy: number, w: number, h: number, z: number) => {
        part.rotation.set(lean, 0, tilt)
        part.position.set(0, cy, 0).applyQuaternion(part.quaternion)
        part.position.x += cx
        part.position.y += y
        part.position.z -= d
        part.scale.set(w, h, z)
        part.updateMatrix()
        if (i < 0) banners!.setMatrixAt(panel, part.matrix)
        else mesh.setMatrixAt(i, part.matrix)
      }
      place(
        index,
        x - (felt ? sleeveInset * side : 0),
        height * 0.5,
        felt ? sleeveInset * 2 : 0.084,
        height,
        felt ? sleeveInset * 2 : 0.084,
      )
      const second = felt ? height : 2.2
      const width = felt ? 0.115 : 0.074
      place(index + 1, x + side, second / 2, width, second, width)
      place(
        -1,
        x + side * (felt ? (1 - sleeveInset) * 0.5 : 0.5),
        felt ? height * bannerCenter : 1.69,
        1,
        felt ? height * bannerScale : 1.1,
        1,
      )
      changed = true
    }
    if (changed) {
      tension.needsUpdate = true
      mesh.instanceMatrix.needsUpdate = banners.instanceMatrix.needsUpdate = true
    }
  }
  // One batch of bowed fabric panels. The white stripe follows the
  // creases across the mesh and both edges meet the upright poles.
  function panels(count: number) {
    const cloth = new T.PlaneGeometry(1, bannerHeight, felt ? 16 : 10, felt ? 14 : 8)
    const p = cloth.attributes.position
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i),
        y = p.getY(i)
      const tension = Math.cos(Math.PI * x)
      const welt = felt && Math.abs(y) > 0.424 ? 0.016 : 0
      p.setXYZ(i, x, y - tension * 0.045, welt + tension * (0.09 + 0.04 * Math.sin(12 * x + 5 * y)))
    }
    cloth.computeVertexNormals()
    const mat = new T.MeshStandardNodeMaterial({ side: T.DoubleSide, roughness: 0.86 })
    mat.maskNode = gateMask
    const stripe = smoothstep(0.079, 0.093, uv().y.sub(0.49).abs()).oneMinus()
    const grain = texture(detail, uv().mul(3.4)).r
    const hem = smoothstep(0.002, 0.008, uv().y.sub(0.966).abs()).oneMinus()
    const seam = hem.max(smoothstep(0.002, 0.008, uv().y.sub(0.034).abs()).oneMinus()).mul(
      smoothstep(
        0.46,
        0.52,
        uv()
          .x.mul(felt ? 13 : 24)
          .fract(),
      ),
    )
    mat.colorNode = vec3(grain.mul(1.52).sub(0.03).max(0.22))
    mat.emissiveNode = vec3(stripe.mul(0.58).add(seam.mul(0.46)))
    if (felt) {
      const nap = texture(detail, uv().mul(0.66))
      const fibres = nap.a.mul(0.94).add(nap.g.mul(0.581)).add(0.21)
      const border = smoothstep(0.002, 0.008, uv().x.sub(0.5).abs().sub(0.473).abs()).oneMinus()
      const thread = border.mul(smoothstep(0.49, 0.58, uv().y.mul(13).fract()))
      const framed = smoothstep(0.014, 0.029, uv().y.sub(0.5).abs().oneMinus().sub(0.5)).oneMinus()
      mat.colorNode = vec3(fibres.mul(0.376))
      mat.emissiveNode = mix(
        vec3(0.026, 0.011, 0.01),
        vec3(0.583, 0.544, 0.511),
        stripe.max(seam).max(thread),
      )
        .mul(fibres)
        .add(vec3(0.168, 0.059, 0.052).mul(framed).mul(air.sun))
    }
    mat.roughnessNode = grain.mul(0.3).add(0.66)
    cloth.setAttribute('gust', new T.InstancedBufferAttribute(new Float32Array(count * 3), 3))
    const gust = attribute('gust', 'vec3')
    const phase = air.clock
      .mul(9)
      .add(gust.z)
      .sub(uv().x.mul(gust.x.mul(0.9)))
      .add(uv().y.mul(2))
    const billow = sin(phase)
      .mul(gust.x.mul(0.012))
      .add(gust.y.mul(-0.32))
      .mul(sin(uv().x.mul(Math.PI)))
    mat.positionNode = positionLocal.add(vec3(0, billow.mul(0.26), billow))
    mat.normalNode = normalFlat
    const flags = new T.InstancedMesh(cloth, mat, count)
    banners = flags
    flags.frustumCulled = false
    flags.count = 0
    flags.castShadow = flags.receiveShadow = true
    scene.add(flags)
    return flags
  }
  function posts() {
    if (!gates.length) return
    const markers = [{ x: 0, d: 2, width: 3.6 }, ...gates]
    const flags = styled ? panels(markers.length * 2) : null
    markers.forEach(({ x, d, width }, i) => {
      const arch = i === 0 || i === gates.length
      const color = arch ? 0x142339 : i % 2 ? 0xfb2716 : 0x0862e2
      const top =
        Math.max(height(x - width, d), height(x + width, d), height(x, d)) +
        (arch ? 4.3 : styled ? (felt ? 2.69 : 2.44) : 2.35)
      for (const side of [-1, 1]) {
        const px = x + width * side,
          base = height(px, d) - 0.25
        const w = arch ? 0.34 : 0.091
        box(px, (base + top) / 2, d, w, top - base, w, color)
        if (flags) {
          if (!arch)
            hinged.push({
              x: px,
              d,
              y: base,
              side,
              height: top - base,
              index: mesh.count - 1,
              panel: flags.count,
              angle: 0,
              speed: 0,
              hit: false,
            })
          part.position.set(px + side * 0.5, base + 1.72, -d)
          part.scale.setScalar(1)
          part.updateMatrix()
          flags.setColorAt(flags.count, tint.setHex(arch ? 0xff5620 : color).multiplyScalar(1.65))
          flags.setMatrixAt(flags.count++, part.matrix)
        } else {
          box(px + side * 0.51, base + 1.72, d, 1.05, 0.81, 0.06, arch ? 0xff5620 : color)
          box(px + side * 0.51, base + 1.68, d - 0.04, 0.68, 0.105, 0.055, 0xffffff)
        }
        box(px + side * 1, base + 1.1, d, 0.064, 2.2, 0.06, color)
      }
      if (arch) {
        box(x, top, d, width * 2 + 0.4, 0.72, 0.47, color)
        for (let n = -3; n <= 3; n++)
          box(x + n * 0.65, top, d - 0.25, 0.36, 0.36, 0.05, n % 2 ? 0xffffff : 0xff5618)
      }
    })
  }
  function park(index: number) {
    const pitch = -Math.atan(0.315)
    for (let i = index - 1; i <= index + 4; i++)
      for (const side of [-1, 1]) {
        const { box: wide, x, start, end, rise } = feature(i, side)
        const d = (start + end) / 2,
          l = (end - start) * Math.hypot(1, 0.315)
        const y = 0.123 + rise - 0.315 * d
        box(x, y - 0.1, d, wide ? 1.48 : 0.24, 0.19, l, 0x1e3249, pitch)
        box(x, y + 0.005, d, wide ? 1.51 : 0.27, 0.047, l, 0xd9e3ef, pitch)
        if (wide) box(x, y - 0.41, d, 1.43, 0.46, l, 0xff5316, pitch)
        else
          for (let p = start + 0.4; p < end; p += 3.5)
            box(x, 0.34 - 0.315 * p, p, 0.14, 0.79, 0.15, 0xff5418)
        for (const p of [start, end])
          box(x, rise - 0.315 * p, p, wide ? 1.5 : 0.25, 0.23, 0.12, 0xff5418)
      }
  }
  let previous = NaN
  return (s: Sled, dt: number) => {
    const d = s.d
    flex(s, dt)
    const index = inPark ? Math.floor(d / parkLength) : -Infinity
    if (index === previous) return
    previous = index
    mesh.count = 0
    if (inPipe) {
      const start = Math.max(38, (index - 1) * parkLength)
      const end = (index + 5) * parkLength
      const mid = (start + end) * 0.5
      for (const x of [-10.2, 10.2])
        box(
          x,
          4.86 - 0.315 * mid,
          mid,
          0.28,
          0.04,
          (end - start) * Math.hypot(1, 0.315),
          0x1595eb,
          -Math.atan(0.315),
        )
    } else if (inPark) park(index)
    else posts()
    mesh.visible = mesh.count > 0
    mesh.instanceMatrix.needsUpdate = true
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
  }
}
