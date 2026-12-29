import type { ArtStyle } from '../../shared/art.ts'
import { pigment } from './pigment.ts'
import * as T from 'three/webgpu'
import {
  attribute,
  cameraPosition,
  interleavedGradientNoise,
  screenCoordinate,
  smoothstep,
  mix,
  positionWorld,
  texture,
  uv,
  vec2,
} from 'three/tsl'
import type { Mountain } from '../levels.ts'
import type { Air } from '../atmosphere/weather.ts'
import { mountain } from '../park.ts'
import { gates } from '../race.ts'
import { center, height } from '../terrain.ts'
import { routes, trailNames, valleyLength } from '../trails.ts'

// Keep the run grades and symbols legible in each palette.
const paints: Record<ArtStyle, [string, string, string, string]> = {
  original: ['#007954', '#006bbb', '#111723', '#ffffff'],
  painterly: ['#007b61', '#1552ac', '#231c45', '#fff4d4'],
  miniature: ['#17634f', '#244679', '#362731', '#fff0d1'],
  pixel: ['#007a58', '#263db8', '#1f133f', '#fffaed'],
  poly: ['#00816b', '#304fc5', '#261c49', '#fff7dd'],
}
// Five directional panels plus three bands for poles, reflective tips and snow.
function panels(id: Mountain, style: ArtStyle) {
  const [easy, intermediate, expert, ink] = paints[style]
  const canvas = document.createElement('canvas')
  canvas.width = 512
  canvas.height = 1024
  const g = canvas.getContext('2d')!
  for (let i = 0; i < 5; i++) {
    g.save()
    g.translate(0, 128 * i)
    g.fillStyle = i < 2 ? easy : i < 4 ? intermediate : expert
    g.fillRect(0, 0, 512, 128)
    g.strokeStyle = g.fillStyle = ink
    g.lineWidth = style === 'pixel' ? 8 : 5
    if (style === 'miniature') {
      g.beginPath()
      g.roundRect(10, 10, 492, 108, 15)
      g.setLineDash([10, 6])
      g.stroke()
      g.setLineDash([])
    } else g.strokeRect(9, 9, 494, 110)
    g.font = style === 'pixel' ? 'bold 54px monospace' : 'bold 52px Barlow, sans-serif'
    g.textBaseline = 'middle'
    g.fillText(trailNames[id][i].toUpperCase(), 84, 67, 318)
    g.beginPath()
    if (i < 2) g.arc(48, 64, 20, 0, 2 * Math.PI)
    else if (i < 4) g.rect(30, 46, 36, 36)
    else {
      g.moveTo(48, 32)
      g.lineTo(69, 64)
      g.lineTo(48, 96)
      g.lineTo(27, 64)
    }
    g.fill()
    g.translate(455, 64)
    g.rotate((Math.sign(i - 2) * Math.PI) / 4)
    g.lineWidth = 12
    g.beginPath()
    g.moveTo(-26, -2)
    g.lineTo(0, -30)
    g.lineTo(26, -2)
    g.moveTo(0, -30)
    g.lineTo(0, 32)
    g.stroke()
    g.restore()
  }
  for (const [i, color] of ['#52392c', '#ffe6a1', '#e5f4ff'].entries()) {
    g.fillStyle = color
    g.fillRect(0, (5 + i) * 128, 512, 128)
  }
  const map = new T.CanvasTexture(canvas)
  map.colorSpace = T.SRGBColorSpace
  if (style === 'pixel') map.magFilter = T.NearestFilter
  return map
}

// Keep one short set of instanced posts ahead. Place the markers outside
// the groomed corridor and omit duplicates at merges and traverses.
export function wayfinding(
  scene: T.Scene,
  air: Air,
  id: Mountain,
  style: ArtStyle,
  detail: T.Texture,
) {
  if (gates.length) return
  const geometry = new T.BoxGeometry()
  const panel = new T.InstancedBufferAttribute(new Float32Array(512), 1)
  geometry.setAttribute('panel', panel)
  const sheet = panels(id, style)
  const index = attribute('panel', 'float')
  const color = texture(
    sheet,
    vec2(uv().x, uv().y.mul(0.94).add(0.03).add(index.negate().add(7)).div(8)),
  ).rgb
  const paint = new T.MeshStandardNodeMaterial({ roughness: 0.84 })
  // Cull the back of a passing sign before it can fill the chase view.
  const distance = positionWorld.sub(cameraPosition).length()
  const opacity = smoothstep(3.7, 5.4, distance).mul(smoothstep(158, 200, distance).oneMinus())
  paint.maskNode = opacity.greaterThan(interleavedGradientNoise(screenCoordinate))
  paint.colorNode = pigment(style, detail, color)
  paint.emissiveNode = color
    .mul(mix(0.08, 0.41, air.night))
    .add(color.mul(index.equal(6).select(air.lampStrength.mul(4), 0)))
  const posts = new T.InstancedMesh(geometry, paint, panel.count)
  posts.castShadow = posts.receiveShadow = true
  posts.frustumCulled = false
  scene.add(posts)
  const part = new T.Object3D()
  let last = NaN
  function box(
    x: number,
    y: number,
    d: number,
    w: number,
    h: number,
    b: number,
    index: number,
    angle = 0,
  ) {
    part.position.set(x, y, -d)
    part.scale.set(w, h, b)
    part.rotation.y = angle
    part.updateMatrix()
    panel.setX(posts.count, index)
    posts.setMatrixAt(posts.count++, part.matrix)
  }
  function post(x: number, d: number, labels: number[], side: number) {
    const y = height(x, d)
    const top = 2.28 + 0.68 * (labels.length - 1)
    box(x, y + top / 2 - 0.37, d, 0.16, top + 0.74, 0.16, 5)
    for (let i = 0; i < labels.length; i++) {
      const h = y + top - i * 0.68
      box(x, h, d - 0.14, 2.48, 0.63, 0.09, labels[i], -side * 0.19)
      box(x, h + 0.338, d - 0.14, 2.5, 0.06, 0.14, 7, -side * 0.19)
    }
  }
  return (distance: number) => {
    const start = Math.floor(distance / 16) * 16
    posts.visible = !!mountain
    if (!mountain || start === last) return
    last = start
    posts.count = 0
    for (let d = start - 16; d <= start + 208; d += 16) {
      const q = d - Math.floor(d / valleyLength) * valleyLength
      const mid = center(d)
      const paths = routes(id, d)
      if (q === 16) post(center(d - 16) + 4.08, d, [1, 2, 3], 1)
      if (q === 160)
        for (const side of [-1, 1]) post(mid + paths[2 + side] + side * 5, d, [2 + 2 * side], side)
      if (q < 32 || q === 160) continue
      for (const i of [0, 1, 2, 3, 4]) {
        const side = Math.sign(i - 2)
        if (side && Math.abs(paths[i] - paths[i - side]) < 14) continue
        if (i !== 2 && q % 32) continue
        for (const edge of [-1, 1]) {
          const u = paths[i] + edge * 6.8
          if (paths.some((v, j) => j !== i && Math.abs(v - u) < 6.75)) continue
          const x = mid + u
          const y = height(x, d)
          box(x, y + 0.55, d, 0.095, 2.65, 0.095, 5)
          box(x, y + 1.76, d, 0.155, 0.36, 0.155, id === 'aurora' ? 6 : i)
          box(x, y + 1.97, d, 0.175, 0.085, 0.175, 7)
        }
      }
    }
    posts.instanceMatrix.needsUpdate = panel.needsUpdate = true
  }
}
