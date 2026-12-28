import * as T from 'three/webgpu'
import { mix, random, smooth, unit } from '../shared/math.ts'
import { isometricCamera } from '../shared/isometric.ts'
import type { Escape } from './escape.ts'

// Tileable value noise, baked once into a small cloud with a lit, turbulent
// rim. Reuse the same texture for suspended powder, impact dust and flares.
function plumeMap() {
  const size = 192
  const data = new Uint8Array(size * size * 4)
  const rand = random(74153)
  const field = Float32Array.from({ length: 256 * 256 }, rand)
  function noise(x: number, y: number) {
    const i = Math.floor(x),
      j = Math.floor(y)
    const u = smooth(x - i),
      v = smooth(y - j)
    const a = (i & 255) + ((j & 255) << 8)
    const b = ((i + 1) & 255) + ((j & 255) << 8)
    return mix(
      mix(field[a], field[b], u),
      mix(field[(a + 256) & 65535], field[(b + 256) & 65535], u),
      v,
    )
  }
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = (x + 0.5) / size,
        v = (y + 0.5) / size
      let n = 0
      for (let f = 5; f <= 160; f *= 2) n += (noise(u * f, v * f) - 0.5) * Math.pow(5 / f, 0.74)
      const radius = 2 * Math.hypot(u - 0.5, v - 0.5)
      const density = 1 - radius + 0.43 * n
      const light = unit(0.77 + n * 0.29 + (v - u) * 0.27 - density * 0.14)
      const i = 4 * (y * size + x)
      data[i] = data[i + 1] = data[i + 2] = 255 * light
      data[i + 3] = 244 * smooth(density / 0.48) * smooth((1 - radius) / 0.22)
    }
  }
  const map = new T.DataTexture(data, size, size)
  map.magFilter = T.LinearFilter
  map.minFilter = T.LinearMipmapLinearFilter
  map.generateMipmaps = map.needsUpdate = true
  return map
}

function rubble(snow: boolean) {
  const geo = new T.IcosahedronGeometry(1, 1)
  const p = geo.getAttribute('position')
  const tones = new Float32Array(p.count * 3)
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i),
      y = p.getY(i),
      z = p.getZ(i)
    const k = 0.96 + 0.14 * Math.sin(8 * x + 13 * y) + 0.11 * Math.cos(19 * z - y)
    p.setXYZ(i, x * k, Math.max(-0.72, y * k), z * k)
    const band = Math.sin(19 * y + 4 * z + 2 * x)
    const tone = (snow ? 0.9 : 0.72) + band * (snow ? 0.1 : 0.24)
    tones.set([tone, tone, tone], 3 * i)
  }
  geo.setAttribute('color', new T.BufferAttribute(tones, 3))
  geo.computeVertexNormals()
  return geo
}

// Both descents use the same world axes. Only query the active terrain
// for height and trail position. No second scene or rear-view render pass.
export function escapeView(
  scene: T.Scene,
  read: () => Escape,
  trail: (d: number) => number,
  ground: (x: number, d: number) => number,
  compact: boolean,
) {
  const { snow, finish } = read()
  const map = plumeMap()
  const dust = new T.InstancedMesh(
    new T.PlaneGeometry(),
    new T.MeshBasicMaterial({
      map,
      transparent: true,
      depthWrite: false,
      alphaTest: 0.012,
      fog: false,
    }),
    208,
  )
  const chunks = new T.InstancedMesh(
    rubble(snow),
    new T.MeshStandardMaterial({
      flatShading: true,
      vertexColors: true,
      roughness: 0.93,
    }),
    202,
  )
  const shade = new T.InstancedMesh(
    new T.PlaneGeometry(),
    new T.MeshBasicMaterial({
      map,
      transparent: true,
      depthWrite: false,
      color: 0x12131a,
      opacity: 0.65,
    }),
    4,
  )
  chunks.receiveShadow = true
  chunks.castShadow = !compact
  dust.renderOrder = 3
  const batches = [dust, chunks, shade]
  for (const batch of batches) {
    batch.frustumCulled = false
    batch.instanceMatrix.setUsage(T.DynamicDrawUsage)
    scene.add(batch)
  }
  const rand = random(9672)
  const seeds = Array.from({ length: 150 }, () => ({
    phase: rand(),
    speed: 0.18 + rand() * 0.4,
    across: rand() * 2 - 1,
    scale: rand(),
    angle: rand() * 6.28,
  }))
  const warm = new T.Color(snow ? 0xfffcf3 : 0xffce94)
  const cold = new T.Color(snow ? 0x96b2d1 : 0x7e5948)
  const stone = new T.Color(snow ? 0xb5d5ed : 0x766b61)
  const flare = new T.Color(0.04, 2.5, 0.65)
  const temp = new T.Object3D()
  const tint = new T.Color()
  const vector = new T.Vector3()
  const up = new T.Vector3(0, 0, 1)
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches
  const count = compact ? 37 : 61
  function puff(
    camera: T.Camera,
    x: number,
    y: number,
    d: number,
    size: number,
    roll: number,
    color: T.Color,
  ) {
    temp.position.set(x, y, -d)
    temp.quaternion.copy(camera.quaternion)
    temp.rotateZ(roll)
    temp.scale.set(size * 1.24, size, 1)
    temp.updateMatrix()
    dust.setColorAt(dust.count, color)
    dust.setMatrixAt(dust.count++, temp.matrix)
  }
  function chunk(x: number, y: number, d: number, size: number, turn: number, light: number) {
    temp.position.set(x, y, -d)
    temp.rotation.set(turn, turn * 0.37, turn * 0.63)
    temp.scale.set(size * 1.14, size, size * 0.91)
    temp.updateMatrix()
    chunks.setColorAt(chunks.count, tint.copy(stone).multiplyScalar(light))
    chunks.setMatrixAt(chunks.count++, temp.matrix)
  }
  function shadow(x: number, y: number, d: number, size: number) {
    const a = ground(x - 0.5, d) - ground(x + 0.5, d)
    const b = ground(x, d + 0.5) - ground(x, d - 0.5)
    temp.position.set(x, y + 0.09, -d)
    temp.quaternion.setFromUnitVectors(up, vector.set(a, 1, b).normalize())
    temp.scale.set(size * 3.7, size * 3, 1)
    temp.updateMatrix()
    shade.setMatrixAt(shade.count++, temp.matrix)
  }
  return (
    camera: T.PerspectiveCamera,
    x: number,
    y: number,
    d: number,
    age: number,
    brief: boolean,
    overhead: boolean,
  ) => {
    const run = read()
    const time = brief ? age : run.time
    const rear = brief || run.lookingBack
    const portrait = camera.aspect < 1
    if (brief && overhead) {
      isometricCamera(camera, vector, {
        x,
        y: y + 0.72,
        z: -d,
        span: snow ? 24 : 32,
        heading: Math.PI,
        grade: snow ? 0.31 : 0.43,
        orbit: -0.7,
        preview: true,
      })
    } else if (rear) {
      const tall = brief && portrait
      const reach = tall ? (snow ? 8.6 : 12.6) : (snow ? 4.9 : 7.3) + (portrait ? 1.6 : 0)
      const shift = brief ? reach * (portrait ? 0.06 : 0.25) : 0
      const focus = tall ? (snow ? -1.1 : -1.82) : brief ? 1.35 : snow ? 2 : 2.35
      camera.position.set(x + reach * 0.17, y + (tall ? 0.85 : snow ? 1.25 : 1.65), -d - reach)
      camera.lookAt(x + shift, y + focus, -d)
      camera.fov = tall ? 71 : portrait ? 65 : 55
      camera.updateProjectionMatrix()
    }
    if (!brief && !reduced) {
      const shake = run.pressure ** 2 * (snow ? 0.031 : 0.046)
      camera.position.x += shake * Math.sin(time * 39.7)
      camera.position.y += shake * Math.cos(time * 48.1)
    }
    for (const b of batches) b.count = 0
    const gap = brief ? (overhead || portrait ? 11 : snow ? 19 : 24) : run.gap
    const front = d - gap
    if (rear || gap < 54) {
      // The breaking crown trails the denser, faster ground flow. Successive
      // columns billow up, drift back and disappear into the following row.
      const width = Math.max(42, gap * 0.91)
      const base = ground(x, front)
      for (let i = 0; i < count; i++) {
        const s = seeds[i]
        const phase = (s.phase + time * s.speed) % 1
        const column = (i / count - 0.5) * 2
        const px = x + column * width + Math.sin(time + s.angle) * 1.6
        const pd = front - 3 - phase * 12 + 4 * Math.sin(column * 8 + time * 0.8)
        const floor = mix(base, ground(px, pd), 0.62)
        const size = (10 + 13 * s.scale) * (0.57 + Math.sin(phase * Math.PI) * 0.61)
        const lift = phase * (10 + s.scale * 12)
        if (rear || Math.abs(px - x) > 5)
          puff(
            camera,
            px,
            floor + lift,
            pd,
            size,
            s.angle + phase * 1.7,
            tint
              .copy(cold)
              .lerp(warm, 0.14 + 0.82 * phase)
              .multiplyScalar(0.7 + 0.46 * s.scale),
          )
      }
      // Tendrils fan out down the sides before the dense core arrives.
      for (let i = 0; i < count * 2; i++) {
        const s = seeds[i]
        const phase = (s.phase + time * (s.speed + 0.37)) % 1
        const wing = Math.abs(s.across)
        const px = x + s.across * (rear ? width : 16)
        const pd = front - 4 + phase * 9 + wing * (rear ? 5 : 24) + Math.sin(s.angle + time) * 1.6
        if (!rear && (pd < d - 10 || (wing < 0.29 && pd > d - 5))) continue
        const floor = ground(px, pd)
        const size = 0.035 + s.scale ** 4 * (snow ? 0.78 : 1.68)
        const arc = 4 * phase * (1 - phase)
        const loft = arc * (size + (0.85 + s.phase * 3.4) / (1 + size * size))
        chunk(
          px,
          floor + loft,
          pd,
          size * smooth(arc * 2),
          s.angle + time * (5 - size),
          0.67 + s.speed,
        )
        // Scattered fragments around the larger pieces sell the scale.
        if (size > 0.54) {
          chunk(
            px + size * 1.4,
            floor + loft * 0.77,
            pd - size,
            0.18 * size * arc,
            time * 10 + i,
            0.85,
          )
          puff(
            camera,
            px,
            floor + loft * 0.6,
            pd - 1.4,
            4.2 * size * arc,
            phase + s.angle,
            tint.copy(cold).lerp(warm, 0.44),
          )
        }
        if (i % 3 === 0)
          puff(
            camera,
            px,
            floor + arc,
            pd - 1.3,
            (3.9 + s.scale * 4.6) * arc,
            s.angle - phase,
            tint.copy(cold).lerp(warm, 0.24 + 0.53 * arc),
          )
      }
    }
    if (!rear && gap < 20) {
      // Low spray washes into the chase camera first. Leave an open line
      // through the centre while the player can still pull clear.
      const reach = smooth(1 - gap / 20)
      for (let i = 0; i < 18; i++) {
        const s = seeds[i]
        const p = (time * s.speed * 2 + s.phase) % 1
        const side = i % 2 ? -1 : 1
        const px = x + side * (7.5 - 4.7 * reach + p * 2 + s.scale)
        const pd = d + p * 13 - 6
        puff(
          camera,
          px,
          ground(px, pd) + p,
          pd,
          reach * (4 + 4 * s.scale) * Math.sin(p * Math.PI),
          s.angle + time * side,
          tint.copy(cold).lerp(warm, 0.6 * p),
        )
      }
    }
    for (const block of run.blocks) {
      const { d: at, radius, height, offset } = block
      const px = trail(at) + offset
      const floor = ground(px, at)
      const scale = radius * (block.hit ? 0.32 : 1)
      chunk(px, floor + height + scale * 0.78, at, scale, (time * 7) / radius, 1.15)
      shadow(px, floor, at, scale)
      for (let i = 0; i < 6; i++) {
        const p = (time * 1.9 + i / 6) % 1
        const drift = run.bank
        const tx = px + p * drift * (snow ? 4 : 6)
        const td = at - p * 3
        puff(
          camera,
          tx,
          ground(tx, td) + p * 1.2,
          td,
          (1 - p) * (1 + radius * 2),
          i - time,
          tint.copy(cold).lerp(warm, 0.5 + p * 0.5),
        )
      }
    }
    if (finish - d < 180) {
      for (const side of [-1, 1]) {
        const px = trail(finish) + side * (snow ? 8 : 10)
        const floor = ground(px, finish)
        for (let i = 0; i < 14; i++) {
          const p = (time * 0.58 + i / 14) % 1
          puff(
            camera,
            px + p * Math.sin(p * 7 + time) + p * 2,
            floor + p * 9,
            finish - p * 2,
            (1.7 + 3.7 * p) * smooth((1 - p) * 3),
            time + i,
            flare,
          )
        }
      }
    }
    for (const b of batches) {
      b.visible = b.count > 0
      b.instanceMatrix.needsUpdate = true
      if (b.instanceColor) b.instanceColor.needsUpdate = true
    }
  }
}
