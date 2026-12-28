import { style } from '../shared/renderer.ts'
import * as T from 'three/webgpu'
import {
  attribute,
  cameraViewMatrix,
  mix,
  normalFlat,
  normalMap,
  normalViewGeometry,
  normalWorldGeometry,
  normalize,
  positionWorld,
  sin,
  smoothstep,
  texture,
  vec2,
  vec3,
  vec4,
} from 'three/tsl'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { modelMesh } from '../shared/models.ts'
import { random } from '../shared/math.ts'
import { islands, shore } from './chart.ts'
import { beacon, escarpment, headlands, rockBuffers } from './headlands.ts'
import type { Atmosphere } from './sky.ts'
import type { Lights } from './lights.ts'
import scanURL from '../assets/coast.glb?url'
import bedsURL from '../assets/surfaces/beds.jpg'
import normalURL from '../assets/surfaces/beds-normal.jpg'
import shaleURL from '../assets/surfaces/shale.png'
import grassURL from '../assets/surfaces/turf.jpg'
import faceURL from '../assets/surfaces/escarpment.jpg'
import faceNormalURL from '../assets/surfaces/escarpment-normal.jpg'

export async function loadCoast(loader: T.TextureLoader) {
  const [scan, beds, relief, grass, face, faceNormal, joints] = await Promise.all([
    new GLTFLoader().loadAsync(scanURL),
    loader.loadAsync(bedsURL),
    loader.loadAsync(normalURL),
    loader.loadAsync(grassURL),
    loader.loadAsync(faceURL),
    loader.loadAsync(faceNormalURL),
    loader.loadAsync(shaleURL),
  ])
  for (const map of [beds, relief, grass, face, faceNormal, joints]) {
    map.wrapS = map.wrapT = T.RepeatWrapping
    map.anisotropy = 4
  }
  face.flipY = faceNormal.flipY = false
  for (const map of [beds, face, grass]) map.colorSpace = T.SRGBColorSpace
  return {
    scan: modelMesh(scan.scene, 'Escarpment').geometry,
    beds,
    relief,
    grass,
    face,
    faceNormal,
    joints,
  }
}
type Coast = Awaited<ReturnType<typeof loadCoast>>

// Use the same dipping shale and sandstone beds across stacks, exposed
// cliffs and loose blocks. Project in metres with Y up on both wall axes.
function geology(
  { beds, relief, grass, face, faceNormal, joints }: Coast,
  air: Atmosphere,
  lights: Lights,
  scanned = false,
) {
  const mat = new T.MeshStandardNodeMaterial()
  const world = positionWorld
  const n = normalWorldGeometry
  const paint = attribute('color', 'vec3')
  const dip = world.y
    .add(world.x.mul(0.023))
    .sub(world.z.mul(0.017))
    .add(sin(world.x.mul(0.12)).mul(0.21))
  const p = vec3(world.x, dip, world.z).mul(vec3(0.053, 0.076, 0.053))
  const w = n.abs().pow(5)
  const weights = w.div(w.x.add(w.y).add(w.z))
  const rock = texture(beds, p.zy)
    .g.mul(weights.x)
    .add(texture(beds, p.xz).g.mul(weights.y))
    .add(texture(beds, p.xy).g.mul(weights.z))
  const fineUV = p.xz.add(p.y.mul(vec2(0.21, 0.8)))
  const fleck = texture(beds, fineUV.mul(2.43)).g
  const soil = texture(grass, fineUV.mul(1.54)).rgb
  const seams = texture(beds, vec2(p.x.add(p.z).mul(0.18), p.y.mul(0.39))).g
  // Project the same fractured strata through both sides of a corner.
  // Joints carry signed tangent relief in RG and sky visibility in B.
  const slab = vec3(world.x, dip, world.z)
    .mul(vec3(0.035, 0.044, 0.035))
    .add(vec3(sin(world.z.mul(0.072)), sin(world.x.mul(0.104)), sin(world.x.mul(0.082))).mul(0.071))
  const jx = texture(joints, slab.zy).rgb
  const jz = texture(joints, slab.xy).rgb
  const cavity = jx.z.mul(weights.x).add(jz.z.mul(weights.z)).add(weights.y.mul(0.67))
  const wetLine = world.y.add(fleck.mul(3)).sub(air.swell.mul(0.67))
  const dry = smoothstep(0.47, 4.85, wetLine)
  const cap = smoothstep(0.28, 0.76, paint.g.add(fleck.mul(1.6)).add(cavity.mul(0.46)).sub(0.61))
  const slope = smoothstep(0.55, 0.94, n.y.add(fleck.mul(0.66))).mul(smoothstep(0.06, 0.18, seams))
  const moss = cap.max(slope.mul(0.72)).mul(dry)
  let tone = rock.mul(1.08).add(0.032)
  if (scanned) {
    tone = texture(face).g.mul(0.92).add(0.056).mul(rock.mul(3.6).add(0.48))
    mat.normalNode = normalMap(texture(faceNormal), vec2(0.83))
  } else {
    const x = texture(relief, p.zy).xy.sub(0.5).mul(weights.x)
    const y = texture(relief, p.xz).xy.sub(0.5).mul(weights.y)
    const z = texture(relief, p.xy).xy.sub(0.5).mul(weights.z)
    const a = jx.xy.sub(0.5).mul(weights.x)
    const b = jz.xy.sub(0.5).mul(weights.z)
    const bump = vec3(y.x.add(z.x), x.y.add(z.y), x.x.add(y.y))
      .mul(1.47)
      .add(vec3(b.x, a.y.add(b.y), a.x).mul(2.34))
    mat.normalNode = normalize(
      mix(normalViewGeometry, normalFlat, 0.43).add(cameraViewMatrix.mul(vec4(bump, 0)).xyz),
    )
  }
  const tint = mix(vec3(0.72, 0.81, 0.9), vec3(1.09, 1.03, 0.91), smoothstep(0.08, 0.23, seams))
  // A second scale of bedding continues across changes in projection and
  // scan boundaries. Narrow pale deposits follow vertical watercourses.
  const band = texture(beds, vec2(p.x.sub(p.z).mul(0.39), p.y.mul(1.68).add(rock.mul(0.051)))).g
  const runoff = texture(beds, vec2(p.y.mul(0.38), p.x.add(p.z).mul(2.13))).g
  const stains = smoothstep(0.23, 0.36, runoff.add(fleck.mul(0.32))).mul(dry)
  const grain = band.mul(4.27).add(0.42).mul(seams.mul(3.38).add(0.51))
  const shale = tint.mul(tone).mul(grain).mul(fleck.mul(2.31).add(0.61)).add(stains.mul(band).mul(0.43))
  const turf = soil.mul(vec3(0.34, 0.68, 0.37)).add(vec3(0.013, 0.022, 0.007))
  const albedo = mix(shale.mul(cavity.mul(1.06).add(0.31)), turf, moss)
    .mul(paint.r)
    .mul(dry.mul(0.74).add(0.38))
  mat.colorNode = albedo.mul(0.83)
  mat.emissiveNode = albedo.mul(lights.rockLight.add(air.ambient.rgb.mul(0.22)))
  if (style === 'painterly' || style === 'pixel') {
    // Large, inclined seams stay legible through the sea fog.
    const strata = dip.add(world.x.mul(0.23)).add(world.z.mul(0.16))
    const layer =
      style === 'pixel'
        ? strata.div(3).floor().mod(3).mul(0.5)
        : strata.mul(0.54).sin().mul(0.5).add(0.5)
    const faceColor = mix(vec3(0.037, 0.075, 0.103), vec3(0.225, 0.264, 0.292), layer)
    // Project steep joints through the horizontal bedding, catching
    // brighter streaks on the exposed facets just below the grassy lip.
    const joint = world.x.add(world.z.mul(0.52)).sub(world.y.mul(0.48))
    const cleft = texture(joints, vec2(joint.mul(0.048), dip.mul(0.008))).z
    const fracture = texture(beds, vec2(joint.mul(0.023), dip.mul(0.003))).g
    const edge = smoothstep(0.43, 0.61, cleft.mul(0.62).add(fracture.mul(0.85)).add(fleck.mul(0.2)))
    const streak = edge.mul(smoothstep(3, 38, world.y)).mul(paint.r)
    const turf = smoothstep(0.18, 0.65, moss)
    const shelf = mix(faceColor, vec3(0.44, 0.425, 0.094), turf)
    mat.colorNode = mix(albedo, shelf.mul(dry.mul(0.61).add(0.39)), 0.72).mul(paint.r)
    mat.emissiveNode = albedo.mul(lights.rockLight).add(
      air.ambient.rgb.mul(
        vec3(0.19, 0.18, 0.14)
          .mul(streak)
          .add(vec3(0.165, 0.136, 0.027).mul(turf))
          .mul(dry),
      ),
    )
    mat.normalNode = normalize(mix(normalViewGeometry, normalFlat, 0.68))
  }
  mat.roughnessNode = dry.mul(0.32).add(0.51).sub(air.storm.mul(0.063)).add(moss.mul(0.14))
  if (style === 'gridlock') {
    const terrace = dip.mul(0.19).floor().mod(3).mul(0.073).add(0.83)
    const granite = vec3(0.17, 0.23, 0.34).mul(terrace)
    const cap = smoothstep(0.58, 0.77, n.y).mul(smoothstep(2, 6, world.y))
    const ridge = mix(granite, vec3(0.22, 0.49, 0.19), cap).mul(paint.r.mul(0.57).add(0.43))
    mat.normalNode = normalFlat
    mat.colorNode = ridge
    mat.emissiveNode = ridge.mul(lights.rockLight.add(air.ambient.mul(0.46)).add(0.18))
    mat.roughnessNode = dry.mul(0.2).add(0.7)
  }
  mat.maskNode = lights.aboveWater
  return mat
}

function surface({ positions, indices, colors }: ReturnType<typeof headlands>) {
  if (style === 'painterly' || style === 'pixel') {
    // Erode only the high headlands. Keep the tidal zone, the beacon
    // platforms and collision radii intact. Scans share these coordinates.
    for (let i = 0; i < positions.length; i += 3) {
      const relief = positions[i + 1] - 18
      if (relief <= 0) continue
      const x = positions[i],
        z = positions[i + 2]
      const crest =
        0.13 * Math.sin(x * 0.067 + z * 0.043) +
        0.062 * Math.cos(z * 0.135 - x * 0.12) +
        0.026 * Math.cos(x * 0.29 + z * 0.31)
      positions[i + 1] += relief * (crest - 0.12)
      positions[i] += Math.tanh(x / 26) * relief * 0.31
    }
  }
  const geo = new T.BufferGeometry()
  geo.setIndex(new T.BufferAttribute(indices, 1))
  geo.setAttribute('position', new T.BufferAttribute(positions, 3))
  geo.setAttribute('color', new T.BufferAttribute(colors, 3))
  geo.computeVertexNormals()
  return geo
}

function outcrops(template: T.BufferGeometry) {
  const source = template.getAttribute('position'),
    uv = template.getAttribute('uv'),
    index = template.getIndex()!
  const strips = islands.flatMap((p) => {
    if (Math.hypot(p.x, p.z) > 235 || (p.high < 15 && p !== beacon)) return []
    const count = Math.max(3, Math.min(5, Math.ceil((2 * Math.PI * p.radius) / 43)))
    return Array.from({ length: count }, (_, strip) => ({ p, strip, count }))
  })
  const vertices = strips.length * source.count
  const data = rockBuffers(vertices, strips.length * index.count)
  const coords = new Float32Array(vertices * 2)
  for (const [n, { p, strip, count }] of strips.entries()) {
    const start = n * source.count
    for (let i = 0; i < source.count; i++) {
      const v = escarpment(p, strip, count, source.getX(i), source.getY(i), source.getZ(i))
      const j = start + i
      data.positions[j * 3] = v.x
      data.positions[j * 3 + 1] = v.y
      data.positions[j * 3 + 2] = v.z
      data.colors[j * 3] = v.shade
      coords[j * 2] = uv.getX(i)
      coords[j * 2 + 1] = uv.getY(i)
    }
    for (let i = 0; i < index.count; i++) data.indices[n * index.count + i] = start + index.getX(i)
  }
  const geo = surface(data)
  geo.setAttribute('uv', new T.BufferAttribute(coords, 2))
  return geo
}

export function cliffs(coast: Coast, stone: T.BufferGeometry, air: Atmosphere, lights: Lights) {
  const mat = geology(coast, air, lights)
  const mesh = new T.Mesh(surface(headlands()), mat)
  mesh.add(new T.Mesh(outcrops(coast.scan), geology(coast, air, lights, true)))
  const rand = random(3397)
  stone.center()
  const vertices = stone.getAttribute('position')
  const shades = []
  for (let i = 0; i < vertices.count; i++) shades.push(0.71 + 0.31 * vertices.getY(i), 0, 0)
  stone.setAttribute('color', new T.Float32BufferAttribute(shades, 3))
  const rocks = islands.filter((p) => Math.hypot(p.x, p.z) < 360)
  const blocks = new T.InstancedMesh(stone, mat, rocks.length * 48)
  const transform = new T.Object3D()
  let index = 0
  for (const p of rocks) {
    for (let j = 0; j < Math.min(48, Math.ceil(p.radius * 1.9)); j++) {
      const a = rand() * Math.PI * 2
      const size = Math.min(p.radius * 0.081, 1) * (0.65 + rand() ** 2 * 4.75)
      const r = shore(p, a) - size * 0.33
      const x = p.x + r * Math.cos(a),
        z = p.z + r * Math.sin(a)
      if (rocks.some((q) => q !== p && Math.hypot(x - q.x, z - q.z) < q.radius * 0.86)) continue
      transform.position.set(x, 0.11 * size, z)
      transform.rotation.set(rand() * 1.25 - 0.55, -a, rand() * 0.85 - 0.37)
      transform.scale.set(size * 0.94, size * (0.74 + rand() * 0.92), size * 1.26)
      transform.updateMatrix()
      blocks.setMatrixAt(index++, transform.matrix)
    }
  }
  blocks.count = index
  mesh.add(blocks)
  return mesh
}
