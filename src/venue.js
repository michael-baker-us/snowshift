import * as T from 'three/webgpu'
import {
  uniform,
  attribute,
  positionLocal,
  positionWorld,
  texture,
  uv,
  vec3,
  smoothstep,
  sin,
  interleavedGradientNoise,
  screenCoordinate,
  cameraPosition,
} from 'three/tsl'
import { lines, parkHeight, parkLength } from './park.js'
import { shadowRange } from './shadows.js'

function canvas(width, height) {
  const c = document.createElement('canvas')
  c.width = width
  c.height = height
  return c.getContext('2d')
}

// Paint in course metres. The same world UVs run across both snow meshes.
export function courseDye() {
  const ctx = canvas(384, 4096)
  ctx.fillStyle = 'black'
  ctx.fillRect(0, 0, 384, 4096)
  ctx.setTransform(16, 0, 0, 4096 / (parkLength * lines.length), 192, 0)
  ctx.fillStyle = ctx.strokeStyle = 'white'
  for (let i = 0; i < lines.length; i++) {
    for (const side of [-1, 1])
      for (let k = 0; k < 6; k++) ctx.fillRect(side * 9.6, i * parkLength + 3 + 12 * k, 0.13, 7.6)
    for (const { width, run, table, lip, landing } of lines[i]) {
      ctx.save()
      ctx.translate(0, parkLength * i + lip)
      ctx.fillRect(-width, -0.48, 2 * width, 0.52)
      ctx.fillRect(-width, -1, 2 * width, 0.13)
      ctx.fillRect(-width, table, 2 * width, 0.22)
      for (const side of [-1, 1]) {
        ctx.save()
        ctx.scale(side, 1)
        ctx.fillRect(width - 0.19, -run, 0.22, run + table)
        for (let k = 0; k < (landing - 2) / 3; k++)
          ctx.fillRect(width - 0.5, table + 2 + 3 * k, 0.54, 1.5)
        ctx.restore()
      }
      ctx.lineWidth = 0.38
      for (let n = 0; n < 3; n++) {
        const y = -run + 3.1 + 1.62 * n
        ctx.beginPath()
        ctx.moveTo(-1.38, y - 0.7)
        ctx.lineTo(0, y)
        ctx.lineTo(1.38, y - 0.7)
        ctx.stroke()
      }
      ctx.restore()
    }
  }
  const dye = new T.CanvasTexture(ctx.canvas)
  dye.flipY = false
  dye.wrapT = T.RepeatWrapping
  dye.anisotropy = 4
  return dye
}

function graphics() {
  const c = canvas(1024, 1024)
  c.fillStyle = 'white'
  c.fillRect(0, 0, 1024, 1024)
  function banner(row, bg, fg, accent, title) {
    c.save()
    c.translate(0, 128 * row)
    c.fillStyle = bg
    c.fillRect(0, 0, 1024, 128)
    for (const edge of [0, 824]) {
      c.fillStyle = accent
      for (let i = 0; i < 3; i++) {
        const u = edge + 44 + i * 48
        c.beginPath()
        c.moveTo(u, 0)
        c.lineTo(u + 32, 0)
        c.lineTo(u - 8, 128)
        c.lineTo(u - 40, 128)
        c.fill()
      }
    }
    c.font = 'italic 900 112px Barlow, sans-serif'
    c.textAlign = 'center'
    c.fillStyle = fg
    c.fillText(title, 512, 103, 602)
    c.restore()
  }
  banner(1, '#0a213b', '#fff', '#ff5814', 'SUMMIT PARK')
  banner(2, '#fc4c0b', '#fff', '#981601', 'DOWNHILL')
  banner(3, '#006392', '#f5ffff', '#00e8fc', 'BIG AIR')
  // Tensioned orange safety net with a heavier woven rim.
  c.clearRect(0, 512, 1024, 128)
  c.fillStyle = '#ff4304'
  for (let i = 0; i < 1024; i += 12) c.fillRect(i, 512, 2.4, 128)
  for (let i = 512; i < 640; i += 12) c.fillRect(0, i, 1024, 2.4)
  for (const v of [512, 633]) c.fillRect(0, v, 1024, 7)
  const tex = new T.CanvasTexture(c.canvas)
  tex.flipY = false
  tex.colorSpace = T.SRGBColorSpace
  tex.anisotropy = 4
  return tex
}

// Build one continuous 72 m section, then reuse it down the course.
// Vertex colours carry metal, padding, safety net and lamp intensities.
export function venue(scene, air) {
  const positions = [],
    colors = [],
    coords = [],
    emission = [],
    bend = [],
    indices = []
  const metal = 0x536271,
    silver = 0xc5ced3,
    dark = 0x192636,
    orange = 0xf7430c,
    white = 0xffffff
  function quad(a, b, c, d, color, row = 0, glow = 0, flex = 0, vertical = false) {
    const i = positions.length / 3
    const col = new T.Color(color)
    for (const p of [a, b, c, d]) {
      positions.push(...p)
      colors.push(col.r, col.g, col.b)
      emission.push(glow)
    }
    bend.push(flex, 0, 0, flex)
    const t = (row + 0.025) / 8,
      u = (row + 0.975) / 8
    if (vertical) coords.push(0.995, t, 0.995, u, 0.005, u, 0.005, t)
    else coords.push(0.005, t, 0.995, t, 0.995, u, 0.005, u)
    indices.push(i, i + 3, i + 1, i + 1, i + 3, i + 2)
  }
  function beam(a, b, r, color, edges = 5) {
    const axis = new T.Vector3().subVectors(new T.Vector3(...b), new T.Vector3(...a)).normalize()
    const x = new T.Vector3(0, 0, 1)
    if (Math.abs(axis.z) > 0.9) x.set(1, 0, 0)
    x.cross(axis).normalize()
    const y = new T.Vector3().crossVectors(axis, x)
    const ring = (p, j) => {
      const t = (2 * Math.PI * j) / edges
      return new T.Vector3(...p)
        .addScaledVector(x, r * Math.cos(t))
        .addScaledVector(y, r * Math.sin(t))
        .toArray()
    }
    for (let j = 0; j < edges; j++) quad(ring(a, j), ring(a, j + 1), ring(b, j + 1), ring(b, j), color)
  }
  function mast(x, d) {
    const y = parkHeight(x, d),
      z = -d
    const h = 11.6
    for (const a of [-1, 1]) {
      for (const b of [-1, 1])
        beam([x + a * 0.46, y - 0.3, z + b * 0.46], [x + a * 0.46, y + h, z + b * 0.46], 0.076, silver)
      for (let j = 0; j < 9; j++) {
        const l = y + j * 1.26
        const w = j % 2 ? 0.46 : -0.46
        beam([x + w, l, z + a * 0.46], [x - w, l + 1.26, z + a * 0.46], 0.05, metal, 4)
        beam([x + a * 0.46, l, z + w], [x + a * 0.46, l + 1.26, z - w], 0.05, metal, 4)
      }
    }
    const p = (u, v, w) => [
      x + u * 0.84 - w * 0.54 * Math.sign(x),
      y + h + v + w * 0.32,
      z + u * 0.54 * Math.sign(x) + w * 0.84 - v * 0.38,
    ]
    for (const w of [-0.22, 0.22])
      quad(p(-1.85, 1, w), p(1.85, 1, w), p(1.85, -1, w), p(-1.85, -1, w), dark)
    for (let j = 0; j < 2; j++)
      for (let i = 0; i < 4; i++) {
        const u = (i - 1.5) * 0.88,
          v = (j - 0.5) * 0.94
        for (const r of [0.39, 0.31]) {
          const w = r > 0.35 ? 0.25 : 0.27
          quad(
            p(u - r, v + r, w),
            p(u + r, v + r, w),
            p(u + r, v - r, w),
            p(u - r, v - r, w),
            r > 0.35 ? silver : 0xeaf8ff,
            0,
            r > 0.35 ? 0 : 5,
          )
        }
      }
  }
  for (const side of [-1, 1]) {
    const x = side * 13.6
    mast(side * 14.5, side === 1 ? 24 : 45)
    for (let i = 0; i < 12; i++) {
      const d = i * 6
      const y = parkHeight(x, d)
      beam([x, y - 0.25, -d], [x, y + 1.65, -d], 0.058, orange)
      const pt = (t, h) => [x - side * 0.11, parkHeight(x, t) + h, -t]
      const row = [1, 2, 4, 4, 3, 4][i % 6]
      const a = side > 0 ? d + 6 : d,
        b = side > 0 ? d : d + 6
      quad(pt(a, 1.46), pt(b, 1.46), pt(b, 0.18), pt(a, 0.18), white, row, 0.09)
      beam(pt(a, 1.48), pt(b, 1.48), 0.05, white, 4)
    }
    for (const d of [11, 28, 33, 56]) {
      const u = side * (d === 11 ? 7.1 : 10.7)
      const y = parkHeight(u, d)
      const h = d === 11 ? 4.6 : 5.7
      const p = (w, v) => [u + side * w, y + v, -d + w * 0.36]
      beam(p(0, -0.2), p(0, h), 0.046, dark)
      beam(p(0, 0), p(0, 1.2), 0.16, orange, 8)
      for (let i = 0; i < 9; i++) {
        const a = i / 9,
          b = (i + 1) / 9
        const width = (t) => 1.06 - 0.66 * t ** 7
        const top = (t) => 1.25 + (h - 1.25) * t
        const row = d === 11 ? 1 : d === 56 ? 3 : 2
        quad(
          p(width(b), top(b)),
          p(0, top(b)),
          p(0, top(a)),
          p(width(a), top(a)),
          white,
          row,
          0.11,
          0.14,
          true,
        )
        const k = coords.length - 8
        if (side > 0) for (let j = 1; j < 8; j += 2) coords[k + j] = (2 * row + 1) / 8 - coords[k + j]
        coords[k] = coords[k + 2] = 0.005 + 0.99 * b
        coords[k + 4] = coords[k + 6] = 0.005 + 0.99 * a
      }
    }
  }
  const geo = new T.BufferGeometry()
  for (const [key, data, n] of [
    ['position', positions, 3],
    ['tint', colors, 3],
    ['uv', coords, 2],
    ['lit', emission, 1],
    ['flex', bend, 1],
  ])
    geo.setAttribute(key, new T.Float32BufferAttribute(data, n))
  geo.setIndex(indices)
  geo.computeVertexNormals()
  const material = new T.MeshStandardNodeMaterial({
    side: T.DoubleSide,
    alphaTest: 0.25,
    roughness: 0.78,
  })
  const print = texture(graphics(), uv())
  const color = print.rgb.mul(attribute('tint', 'vec3'))
  material.colorNode = color
  material.opacityNode = print.a
  material.emissiveNode = color.mul(attribute('lit', 'float')).mul(air.night.mul(0.9).add(0.48))
  material.positionNode = positionLocal.add(
    vec3(0, 0, sin(positionLocal.y.mul(3).add(air.wind.mul(1.8))).mul(attribute('flex', 'float'))),
  )
  const origin = uniform(0)
  const dist = cameraPosition.z.sub(positionWorld.z)
  const noise = interleavedGradientNoise(screenCoordinate)
  // Drop foreground banners once the skier passes their poles.
  const behind = positionWorld.z.sub(origin)
  material.maskNode = smoothstep(125, 182, dist)
    .max(smoothstep(0.7, 3.4, behind))
    .lessThanEqual(noise)
  material.maskShadowNode = smoothstep(
    shadowRange.casterFull,
    shadowRange.casterEnd,
    origin.sub(positionWorld.z),
  )
    .lessThanEqual(noise)
    .and(print.a.greaterThan(0.25))
  material.receivedShadowNode = air.shadowFade
  const mesh = new T.InstancedMesh(geo, material, 5)
  mesh.frustumCulled = false
  mesh.castShadow = mesh.receiveShadow = true
  scene.add(mesh)
  const matrix = new T.Matrix4()
  let first
  return (s) => {
    origin.value = -s.d
    const start = Math.floor((s.d - 16) / parkLength)
    if (first === start) return
    first = start
    for (let i = 0; i < 5; i++) {
      const d = (first + i) * parkLength
      mesh.setMatrixAt(i, matrix.makeTranslation(0, -0.315 * d, -d))
    }
    mesh.instanceMatrix.needsUpdate = true
  }
}
