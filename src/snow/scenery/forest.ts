import { stylizedMaterials } from './stylizedMaterials.ts'
import { shadowBatch } from './shadowBatch.ts'
import { mountainLimit } from '../trails.ts'
import { polyPine } from '../../shared/polyPine.ts'
import type { ArtStyle } from '../../shared/art.ts'
import { villageMaterial } from './village.ts'
import { artTree } from '../../shared/artTrees.ts'
import { modelMesh } from '../../shared/models.ts'
import type { Maps } from '../renderTypes.ts'
import type { SnowWake } from '../wake.ts'
import type { Air } from '../atmosphere/weather.ts'
import type { Sled } from '../physics.ts'
import type { Prop, Release } from '../types.ts'
import { inAvalanche, mountain, inGlacier, inPark } from '../park.ts'
import { uploadActive } from '../../shared/uploads.ts'
import * as T from 'three/webgpu'
import {
  attribute,
  uv,
  varying,
  vec2,
  vec3,
  vec4,
  texture,
  normalView,
  positionWorld,
  smoothstep,
  mix,
  positionGeometry,
  normalGeometry,
  normalWorld,
  positionLocal,
  sin,
  interleavedGradientNoise,
  screenCoordinate,
  uniform,
} from 'three/tsl'
import { treeForm } from './woodland.ts'
import { sway, resetTree } from '../atmosphere/wind.ts'
import { flagMotion, gateFabric } from './gates.ts'
import { hearth } from './hearth.ts'
import { surfaces } from './materials.ts'
import { cableGeometry, lift, liftProfile } from './lift.ts'
import { length, liftOffset, pisteOffsets } from '../course.ts'
import { height, center } from '../terrain.ts'
import { random } from '../../shared/math.ts'
import { shadowRange } from '../shadows.ts'
import { surface } from '../surface.ts'
import {
  branchDetail,
  fade,
  horizon,
  retain,
  sceneryEnd,
  streamCourse,
  visibility,
} from './visibility.ts'
import { buildPiste, snow } from '../snow.ts'

function hasCanopy(p: Prop): p is Prop & Canopy {
  return p.form !== undefined
}
interface Canopy {
  x: number
  y: number
  d: number
  scale: number
  form: ReturnType<typeof treeForm>
}

const dummy = new T.Object3D()

// Intersecting, curved foliage shells around the axis of each tree. All three
// silhouettes share one atlas. Secondary shells taper to avoid a dense crown.
function crown(column: number, near: boolean, style: ArtStyle) {
  if (style === 'poly') return polyPine(true, column)
  if (style !== 'original') return artTree(column, true, style === 'miniature')
  const verts = [],
    tex = [],
    coverage = [],
    indices = []
  // Keep the primary silhouette identical when switching detail levels.
  const layers = 12
  for (const angle of near ? [0, 0.595, -0.608] : [0]) {
    const base = verts.length / 3
    for (let j = 0; j <= layers; j++) {
      for (let i = 0; i <= 8; i++) {
        const u = i / 8,
          v = j / layers
        const x = (u - 0.5) * 5.56 * (angle ? 0.61 : 1)
        const z =
          Math.sin(v * 19 + column) * 0.11 * (1 - v) +
          Math.abs(x) * (0.15 + Math.cos(v * 15) * 0.08)
        const forward = angle === 0 ? 0.17 * (1 - v) : -0.065
        verts.push(
          x * Math.cos(angle) + z * Math.sin(angle),
          v * 11 - 0.21,
          z * Math.cos(angle) - x * Math.sin(angle) + forward,
        )
        tex.push(((angle ? (column + 1) % 3 : column) + 0.008 + 0.984 * u) / 3, v)
        coverage.push(1, angle ? 0.5 : 0)
        const k = base + j * 9 + i
        if (i && j) indices.push(k - 10, k - 9, k, k - 10, k, k - 1)
      }
    }
  }
  // Irregular whorls of sagging boughs surround a narrower crown. Each
  // branch curves across its width, with the tips hanging under snow load.
  if (near) {
    const rand = random(711 + 41 * column)
    const addBough = (
      a: number,
      h: number,
      reach: number,
      cell: number,
      start: number,
      rake: number,
      spread: number,
      offset: number,
    ) => {
      const base = verts.length / 3
      const v = 0.177 + rand() * 0.27
      const sign = rand() > 0.5 ? 1 : -1
      const ca = Math.cos(a),
        sa = Math.sin(a)
      const dip = 0.12 + rand() * 0.25
      const twist = (rand() - 0.5) * 0.64
      for (let i = 0; i <= 6; i++) {
        const u = i / 6
        const r = start + u * reach
        const taper = 0.1 + 0.9 * Math.sin((0.12 + 0.88 * u) * Math.PI) ** 0.63
        for (let j = 0; j <= 4; j++) {
          const w = j / 2 - 1
          const k = base + 5 * i + j
          const s = (rand() - 0.5) * 0.108
          const y =
            h -
            u * (dip + reach * rake) -
            u * u * 0.16 +
            taper * spread * (0.19 - 0.34 * w * w + 0.27 * w + s) +
            s * u
          const z = offset + taper * spread * (w * 0.41 + s) + twist * u * u
          verts.push(r * ca - z * sa, y, r * sa + z * ca)
          // Follow the droop in the photograph to keep snow above needles.
          tex.push((cell + 0.5 + sign * (0.043 + u * 0.425)) / 3, v + 0.062 * w - 0.071 * u)
          coverage.push(i === 6 || j === 0 || j === 4 ? 0 : 0.89 + rand() * 0.57, 1)
          if (i && j) indices.push(k - 6, k - 5, k, k - 6, k, k - 1)
        }
      }
    }
    for (let b = 0; b < 62; b++) {
      const a = b * 2.4 + rand() * 0.37
      const h = 1.47 + b * 0.14 + rand() * 0.27
      const reach = (2.84 - h * 0.239) * (0.72 + rand() * 0.38)
      const cell = (b + column) % 3
      const rake = 0.093 + 0.094 * rand()
      addBough(a, h, reach, cell, 0.04, rake, 0.44 + reach * 0.31, 0)
      // Secondary shoots hang below alternating lower limbs.
      if (h < 6 && b % 2 === 0) {
        addBough(
          a,
          h - 0.19,
          reach * 0.58,
          cell,
          reach * 0.36,
          rake + 0.136,
          0.51,
          rand() * 0.32 - 0.16,
        )
      }
    }
  }
  const geo = new T.BufferGeometry()
  geo.setAttribute('branch', new T.Float32BufferAttribute(coverage, 2))
  geo.setIndex(indices)
  geo.setAttribute('position', new T.Float32BufferAttribute(verts, 3))
  geo.setAttribute('uv', new T.Float32BufferAttribute(tex, 2))
  geo.computeVertexNormals()
  return geo
}

// Generate the ridge trees and young growth once per streamed section.
function forestMargins(i: number, items: Prop[]) {
  const rand = random(510491 + i * 37)
  const margins: (Canopy & { ridge: boolean })[] = []
  function extra(x: number, d: number, scale: number, ridge: boolean) {
    margins.push({
      x,
      d,
      scale,
      ridge,
      y: height(x, d) + (ridge ? -0.67 : 0.038),
      form: treeForm(x, d, rand),
    })
  }
  for (const side of [-1, 1]) {
    for (let t = rand() * 7; t < length; t += 3 + rand() * 7) {
      if (i % 3 === 0 && Math.abs(t - liftOffset) < 6) continue
      const d = i * length + t
      extra(
        center(d) + side * ((mountain ? mountainLimit + 1 : inPark ? 34 : 116) + rand() * 9),
        d,
        0.51 + rand() * 1.03,
        true,
      )
    }
  }
  for (const p of items) {
    if (!['Rock', 'Spruce', 'Birch'].includes(p.type) || Math.abs(p.x - center(p.d)) < 14) continue
    const count = Math.floor(3.6 * rand() ** 2)
    for (let k = 0; k < count; k++) {
      const a = 2.4 * k + p.yaw
      const x = p.x + Math.sin(a) * (1.4 + rand() * 1.36)
      const d = p.d + Math.cos(a) * 1.94
      if (Math.abs(x - center(d)) > 13.3) extra(x, d, 0.085 + rand() * 0.28, false)
    }
  }
  return margins
}

export function forest(
  scene: T.Object3D,
  assets: T.Object3D,
  powder: T.Texture,
  atlas: T.Texture,
  wake: SnowWake,
  air: Air,
  detail: T.Texture,
  peaks: T.Texture,
  spindrift: T.Texture,
  maps: Maps | null,
  style: ArtStyle = 'original',
  phone = false,
) {
  const miniature = style === 'miniature'
  const lodgeHeight = miniature ? 0.807 : 1
  const smoke = hearth(scene, spindrift, air)
  const heaps: Record<string, T.InstancedMesh> = {}
  const {
    material: ground,
    syncWake,
    displacement,
    flockLayer,
  } = snow(powder, wake, air, detail, style)
  const winterForms = new WeakMap<Prop, Canopy>()
  const stream = streamCourse(
    function* (i, items, nearby) {
      const mesh = yield* buildPiste(ground, i * length, (i + 1) * length, nearby, miniature)
      const crossing =
        (mountain === 'pass' || inAvalanche) && i % 3 === 0 ? liftProfile(i, miniature) : null
      // Looking down exposes the ground behind the start, even in the park.
      // Share the terrain buffers and keep only the draw range independent.
      const geo = new T.BufferGeometry()
      for (const [k, v] of Object.entries(mesh.geometry.attributes)) geo.setAttribute(k, v)
      geo.setIndex(mesh.geometry.index)
      const rear = new T.Mesh(geo, ground)
      rear.visible = false
      rear.receiveShadow = true
      if (style !== 'original') {
        const forms = random(i * 169 + 719)
        for (const p of items)
          if (p.type === 'Snag' || p.type === 'Birch') {
            const form = treeForm(p.x, p.d, forms)
            form.width *= 0.97
            winterForms.set(p, { x: p.x, y: p.y, d: p.d, scale: p.scale * 0.92, form })
          }
      }
      return { mesh, rear, items, margins: forestMargins(i, items), crossing }
    },
    ({ mesh, rear }) => {
      scene.add(mesh, rear)
    },
    ({ mesh, rear }) => {
      scene.remove(mesh, rear)
      rear.geometry.dispose()
      mesh.geometry.dispose()
    },
  )
  const lists = stream.live
  const layer = surface(ground, miniature)
  scene.add(layer.mesh)
  if (miniature) scene.add(flockLayer(layer.bedHeight, layer.bedIce, phone))
  const {
    prop,
    coach,
    glazing,
    stone,
    bark: trunk,
    winterWood,
  } = maps ? surfaces(detail, peaks, atlas, air, maps) : stylizedMaterials(air, detail, style)
  const response = attribute('weatherMotion', 'vec4')
  const cloth = gateFabric(air, detail, response, style)
  const foliage = new T.MeshBasicNodeMaterial({ side: T.DoubleSide, alphaTest: 0.4 })
  atlas.colorSpace = T.SRGBColorSpace
  const form = attribute('crownForm', 'vec4')
  // Mirror within each atlas cell. The uppermost branch of the windswept
  // spruce otherwise always points to the right, even in a mixed stand.
  if (style === 'pixel') {
    atlas.magFilter = T.NearestFilter
    atlas.minFilter = T.NearestMipmapNearestFilter
  }
  const columns = style === 'original' ? 3 : 1
  const cell = uv().x.mul(columns)
  const mirror = form.z.greaterThan(Math.PI)
  const flipped =
    columns === 1 ? uv().x.oneMinus() : cell.floor().add(cell.fract().oneMinus()).div(columns)
  const u = mirror.select(flipped, uv().x)
  // The crowns have independent silhouettes. Mirror inside each cell.
  const branch = attribute('branch', 'vec2')
  const foliageUV = miniature
    ? vec2(
        branch.x
          .greaterThan(0.5)
          .select(u.mul(403 / 1536).add(542 / 1536), u.mul(523 / 1536).add(6 / 1536)),
        uv().y,
      )
    : vec2(u, uv().y)
  const needles = texture(atlas, varying(foliageUV))
  const level = positionGeometry.y.div(11).clamp()
  const shade = mix(vec3(0.29, 0.39, 0.51), vec3(0.83, 0.91, 1.02), smoothstep(0.054, 0.77, level))
  const rim = smoothstep(-1.75, 0.54, positionGeometry.x).oneMinus().mul(level.mul(0.52).add(0.42))
  const backlight = air.solar.mul(0.6).mul(rim).mul(air.sun)
  const fleck = texture(
    detail,
    positionGeometry.xy.add(positionGeometry.z.mul(0.19)).add(form.z).mul(0.67),
  )
  const variation = fleck.r.mul(0.5).add(0.76)
  const tipWeight = positionGeometry.xz.length().mul(0.42).clamp(0, 1)
  const bough = sin(
    form.z.add(positionGeometry.y.mul(3.72)).add(positionGeometry.x).sub(air.clock.mul(3.6)),
  )
  const tipOscillation = sin(
    positionGeometry.z.mul(4.8).add(positionGeometry.y.mul(6.3)).add(air.clock.mul(6.94)),
  )
  const flex = response.y
    .mul(tipWeight)
    .mul(bough.mul(0.56).add(tipOscillation.mul(0.29)).add(0.84))
  const rebound = response.z.oneMinus().mul(0.23).mul(tipWeight).mul(response.w)
  // Lift the skirt of mature trees, retaining the stem down to the ground.
  // Both detail levels use the same profile, including the lee-side gaps.
  const liftBase = smoothstep(0, 0.12, level).mul(level.oneMinus()).mul(form.x)
  const tier = sin(positionGeometry.y.mul(3.17).add(form.z).add(positionGeometry.x.mul(0.72)))
  const spread =
    style !== 'original'
      ? tier.mul(0.018)
      : level
          .sub(0.36)
          .mul(form.y)
          .add(tier.mul(0.106))
          .sub(response.w.mul(branch.y.oneMinus()).mul(0.137))
  const hook = smoothstep(0.86, 1, level).mul(cell.floor().equal(2).select(1, 0))
  const leader = hook.mul(sin(form.z)).mul(-0.69)
  const lean = response.x.mul(level.pow(2.4)).add(leader)
  foliage.positionNode = positionLocal.add(
    vec3(
      lean.add(flex).add(positionGeometry.x.mul(spread)),
      flex.mul(positionGeometry.x).mul(0.55).add(rebound).add(liftBase),
      lean.mul(0.17).add(flex.mul(0.46)).add(positionGeometry.z.mul(spread)),
    ),
  )
  const coverage = smoothstep(0.17, 0.64, needles.g)
  const snowLoss = response.z.oneMinus().mul(coverage).mul(level.oneMinus()).mul(0.58)
  // Trace the sightline in the ground plane for a high camera. A bough
  // directly above the skier can be in front of them along world Z.
  const overhead = uniform(0)
  const rider = uniform(new T.Vector3())
  const eye = uniform(new T.Vector3())
  const sightSlope = uniform(new T.Vector2())
  const offset = positionWorld.sub(rider)
  const behind = offset.z
  const along = mix(behind, offset.y, overhead)
  const cross = vec2(offset.x, mix(offset.y, behind, overhead))
  const delta = cross.sub(sightSlope.mul(along.max(0)))
  const radius = delta.mul(vec2(1, 0.81)).length()
  const occlusion = smoothstep(0.16, 0.77, along).mul(smoothstep(0.79, 1.48, radius).oneMinus())
  const noise = interleavedGradientNoise(screenCoordinate)
  const visible = occlusion.lessThanEqual(noise).select(1, 0)
  // A single opaque, depth-writing pass. Dither the far rim into the
  // atmosphere so the end of a 72 m terrain section is never exposed.
  const distance = behind.negate()
  const rimFade = smoothstep(234, horizon, distance)
  // Fade only the unrideable skirt. The outer trails must have solid ground.
  const lateral = attribute('lateral', 'float').abs()
  const narrowSides = smoothstep(128, 161, lateral)
  const wideSides = smoothstep(mountainLimit + 14, pisteOffsets[pisteOffsets.length - 1], lateral)
  const sides = inGlacier || inAvalanche ? narrowSides : mix(wideSides, narrowSides, air.park)
  ground.maskNode = rimFade
    .max(sides)
    .max(smoothstep(120, 176, behind))
    .lessThanEqual(noise)
  ground.receivedShadowNode = air.shadowFade
  stone.opacityNode = visible
  winterWood.opacityNode = visible
  const heightFactor = positionGeometry.y.max(0).mul(0.1).pow(2)
  winterWood.positionNode = positionLocal.add(vec3(heightFactor.mul(response.x), 0, 0))
  trunk.opacityNode = visible
  trunk.positionNode = positionLocal.add(
    vec3(
      positionGeometry.y
        .div(11)
        .max(0)
        .pow(2.4)
        .mul(response.x)
        .add(response.y.mul(positionGeometry.y.max(0).pow(2))),
      0,
      0,
    ),
  )
  // Break up cut edges with needle-scale variation and soften the handoff
  // from near boughs to the distant crown over the approach.
  const twig = smoothstep(0.78, 0.94, branch.y)
  const ragged = branch.x.add(fleck.a.sub(0.5).mul(0.51)).add(fleck.r.sub(0.5).mul(0.46))
  const branchMask = ragged.mul(smoothstep(0.045, 0.18, normalView.z.abs()))
  const shell = smoothstep(0.2, 0.38, branch.y)
  // Reveal extra branches along their own needle texture. A screen-space
  // pattern here would shimmer across the crown every time the camera moved.
  const threshold = fleck.r.mul(0.56).add(fleck.a.mul(0.24)).add(0.1)
  const extra = smoothstep(-0.08, 0.08, response.w.sub(threshold))
  const matte = mix(1, extra, shell).mul(mix(1, branchMask, twig))
  const sunlit = coverage.mul(air.sun).mul(rim).mul(0.24)
  const ambientTint = air.diffuse.mul(vec3(1.02, 0.91, 0.68))
  const tint = ambientTint.add(air.solar.mul(air.sun).mul(0.39))
  // Reduce the white cap selectively on exposed branches. Bare needles
  // range from olive in sheltered pockets to blue-green on the ridge.
  const washed = smoothstep(0.07, 0.63, needles.g)
  const evergreen = mix(vec3(0.84, 0.89, 0.61), vec3(0.66, 0.97, 1.07), form.w)
  const needleTint = mix(evergreen, vec3(1), washed)
  const cap = form.w.mul(0.98).add(0.38).add(fleck.r.sub(0.5).mul(0.54))
  foliage.colorNode = vec4(
    needles.rgb
      .mul(needleTint)
      .mul(mix(1, cap, washed))
      .mul(shade.add(backlight))
      .mul(variation)
      .mul(tint)
      .add(air.solar.mul(sunlit))
      .mul(snowLoss.oneMinus()),
    needles.a.mul(matte).mul(mix(1, smoothstep(0.072, 0.135, level), response.w)),
  )
  if (style !== 'original') {
    const source = style === 'pixel' ? needles.rgb.mul(12).add(0.44).floor().div(12) : needles.rgb
    const snowCover = source
      .mul(snowLoss.oneMinus())
      .mul(variation)
      .mul(mix(vec3(0.47, 0.62, 0.72), vec3(0.97, 1, 1), coverage))
    const light = air.diffuse
      .mul(vec3(0.73, 0.8, 0.79))
      .add(air.solar.mul(air.sun).mul(rim.mul(0.68).add(0.06)))
    let pine = snowCover.mul(light).mul(level.mul(0.42).add(0.83))
    if (miniature) {
      const floor = air.diffuse.mul(vec3(0.476, 0.509, 0.509))
      const lit = air.solar.mul(air.sun).mul(rim.oneMinus().mul(0.294).add(0.036))
      const crystals = fleck.r.mul(0.973).add(0.536)
      // Soft snow catches light at the edges of the outer boughs.
      const frost = smoothstep(0.132, 0.579, needles.g)
      const fringe = smoothstep(0.47, 0.988, needles.a).oneMinus().mul(fleck.r)
      const tips = fleck.a
        .pow(3)
        .mul(coverage)
        .mul(rim.mul(0.653).add(0.139))
        .add(fringe.mul(0.581))
        .mul(air.sun)
      pine = needles.rgb
        .mul(snowLoss.oneMinus())
        .mul(crystals)
        .mul(floor.add(lit))
        .mul(form.w.mul(0.31).add(0.69))
        .mul(frost.mul(0.201).add(0.916))
        .add(vec3(0.027, 0.027, 0.019).mul(air.sun).mul(rim))
        .add(air.solar.mul(tips))
    }
    foliage.colorNode = vec4(pine, needles.a)
  }
  // Three reuses colorNode.a in the depth pass. Keep camera cutaways in
  // opacityNode so walking past a trunk never erases its cast shadow.
  foliage.opacityNode = visible
  const wire = new T.MeshStandardNodeMaterial({ color: 0x182638 })
  const climb = attribute('cableRun', 'vec3').dot(attribute('cableGrade', 'vec3'))
  if (miniature) {
    const cable = texture(detail, positionGeometry.xy.mul(0.12)).a
    wire.emissiveNode = vec3(2.68, 1.72, 1.23)
      .mul(air.sun)
      .mul(cable)
      .mul(smoothstep(0.092, 0.81, normalGeometry.y))
  }
  wire.positionNode = positionLocal.add(vec3(0, climb, 0))
  const reveal = attribute('rangeWeight', 'float')
  const show = reveal.greaterThan(noise)
  // Both tree meshes have the same primary shell. Keep it casting through
  // the detail switch. Only the extra needles depend on branch detail.
  const castWeight = smoothstep(shadowRange.casterFull, shadowRange.casterEnd, distance).oneMinus()
  const cast = reveal.mul(castWeight).greaterThan(noise)
  const pine = style === 'poly' ? new T.MeshLambertNodeMaterial({ vertexColors: true }) : null
  if (pine) {
    // Bounce from the slope separates the shadowed folds even when
    // looking directly towards a low sun.
    const fill = mix(vec3(0.65, 0.83, 1.18), vec3(0.08, 0.27, 0.56), air.night)
    const skyward = normalWorld.y.mul(0.64).add(0.42).clamp()
    const ice = attribute('color', 'vec3')
    const sheen = skyward.add(normalWorld.x.mul(-0.17)).max(0)
    const glow = smoothstep(0.12, 0.79, normalWorld.x.negate().add(normalWorld.y.mul(0.23)))
      .mul(air.solar)
      .mul(0.79)
    pine.emissiveNode = ice
      .mul(fill.add(glow))
      .mul(sheen.mul(0.68).add(0.23))
      .mul(form.w.mul(0.75).add(0.56))
      .mul(response.z.mul(0.32).add(0.68))
    pine.positionNode = positionLocal.add(
      vec3(
        response.x.mul(level.pow(2.4)).add(flex),
        liftBase.mul(0.54).add(rebound),
        flex.mul(0.38),
      ),
    )
  }
  const village = miniature ? villageMaterial(atlas, peaks, detail, air) : null
  for (const mat of [
    wire,
    stone,
    winterWood,
    trunk,
    cloth,
    foliage,
    prop,
    coach,
    glazing,
    ...(pine ? [pine] : []),
    ...(village ? [village] : []),
  ]) {
    mat.maskNode = show
    mat.maskShadowNode = cast
    mat.receivedShadowNode = air.shadowFade
  }
  if (pine) {
    // A broad triangular bough can fill the frame on a close pass.
    // Clear it just behind the rider, well before it reaches the lens.
    const close = smoothstep(0.09, 0.48, along).mul(smoothstep(1.45, 1.81, radius).oneMinus())
    pine.maskNode = show.and(close.lessThanEqual(noise))
  }
  const clearSight = show.and(visible.greaterThan(0))
  if (village) village.maskNode = clearSight
  coach.maskNode = glazing.maskNode = wire.maskNode = clearSight
  if (miniature) {
    // Open the gaps between needle clusters for light coming through
    // the crown. Keep the mask anchored in the moving branches.
    const crown = sin(
      positionGeometry.y.mul(5.2).add(fleck.r.mul(1.75)).add(positionGeometry.x.mul(0.7)),
    )
    const transmission = crown.mul(0.409).add(0.631).add(fleck.r.sub(0.5).mul(0.95))
    foliage.maskShadowNode = cast.and(needles.a.greaterThan(transmission))
  }
  // A gate just passed can sweep across the whole portrait view.
  // Clear the camera sight line without removing shadows on the snow.
  prop.maskNode = cloth.maskNode = clearSight
  for (const name of [
    'Pine0',
    'Pine1',
    'Pine2',
    'Far0',
    'Far1',
    'Far2',
    'Trunk',
    'Birch',
    'Snag',
    'Scrub',
    'Rock0',
    'Rock1',
    'Rock2',
    'Flag',
    'Lodge',
    'Lift',
    ...(miniature ? [] : ['Glazing', 'Basket']),
    'Fence',
    'Cable',
    'Tower',
  ]) {
    const tree = name.startsWith('Pine') || name.startsWith('Far')
    const bare = name === 'Birch' || name === 'Snag'
    const model = miniature && (name === 'Lift' || name === 'Lodge')
    const geo = tree
      ? crown(Number(name.at(-1)), name.startsWith('Pine'), style)
      : name === 'Cable'
        ? cableGeometry(style === 'pixel', style !== 'original')
        : modelMesh(assets, model ? 'Diorama' + name : name).geometry
    const mat =
      model && village
        ? village
        : bare
          ? winterWood
          : name === 'Trunk' || name === 'Scrub'
            ? trunk
            : name === 'Flag'
              ? cloth
              : tree
                ? (pine ?? foliage)
                : name === 'Cable'
                  ? wire
                  : name === 'Glazing'
                    ? glazing
                    : name === 'Lift' || name === 'Basket'
                      ? coach
                      : name.startsWith('Rock')
                        ? stone
                        : prop
    if (name === 'Cable')
      geo.setAttribute('cableGrade', new T.InstancedBufferAttribute(new Float32Array(960 * 3), 3))
    if (name === 'Flag')
      geo.setAttribute('hoist', new T.InstancedBufferAttribute(new Float32Array(960), 1))
    if (tree)
      geo.setAttribute('crownForm', new T.InstancedBufferAttribute(new Float32Array(960 * 4), 4))
    if (tree || bare || name === 'Flag' || name === 'Trunk' || name === 'Scrub') {
      geo.setAttribute(
        'weatherMotion',
        new T.InstancedBufferAttribute(new Float32Array(960 * 4), 4),
      )
    }
    geo.setAttribute('rangeWeight', new T.InstancedBufferAttribute(new Float32Array(960), 1))
    const obj = new T.InstancedMesh(geo, mat, 960)
    obj.frustumCulled = false
    obj.castShadow = name !== 'Glazing'
    obj.receiveShadow = true
    obj.count = 0
    scene.add(obj)
    heaps[name] = obj
  }
  const batches = Object.values(heaps)
  // Suspension cables have per-instance endpoints in the vertex shader.
  const orderShadows = batches
    .filter((mesh) => mesh.castShadow && mesh !== heaps.Cable)
    .map(shadowBatch)
  function put(
    type: string,
    x: number,
    y: number,
    d: number,
    ry: number,
    sx: number,
    sy = sx,
    sz = sx,
    rz = 0,
    rx = 0,
    weight = 1,
  ) {
    if (weight <= 0) return
    const mesh = heaps[type]
    if (mesh.count >= mesh.instanceMatrix.count) return
    mesh.geometry.attributes.rangeWeight.setX(mesh.count, weight)
    dummy.position.set(x, y, -d)
    dummy.rotation.set(rx, ry, rz, 'YXZ')
    dummy.scale.set(sx, sy, sz)
    dummy.updateMatrix()
    mesh.setMatrixAt(mesh.count++, dummy.matrix)
  }
  function canopy(
    p: Canopy,
    near: boolean,
    bend: number,
    flex: number,
    charge: number,
    detailWeight: number,
    weight: number,
  ) {
    const { form, scale, x, y, d } = p
    const name = (near ? 'Pine' : 'Far') + form.column
    const batch = heaps[name]
    const attrs = batch.geometry.attributes
    attrs.weatherMotion.setXYZW(batch.count, bend, flex, charge, detailWeight)
    attrs.crownForm.setXYZW(
      batch.count,
      (form.skirt - 0.075) * 11 * scale,
      form.taper * scale,
      form.phase,
      form.frost,
    )
    // Compress the height range from above so a mature spruce cannot
    // hide the next turn. Leave the stems on their collision coordinates.
    const size = pine ? 0.8 * Math.pow(scale, 0.69) : scale
    const growth = miniature ? 1.065 : 1
    put(
      name,
      x,
      y,
      d,
      form.yaw,
      size * form.width * (miniature ? 0.967 : 1),
      size * growth,
      size * form.width,
      form.lean,
      0,
      weight,
    )
  }
  // The camera and the sun see different things. A spruce behind the
  // rider can still cast a long shadow onto their trail at sunrise.
  const view = new T.Frustum(),
    sunlight = new T.Frustum()
  const matrix = new T.Matrix4()
  const sphere = new T.Sphere()
  function frustum(out: T.Frustum, camera: T.Camera) {
    matrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
    out.setFromProjectionMatrix(matrix, camera.coordinateSystem)
  }
  function inRange(x: number, y: number, d: number, dist: number, r: number) {
    sphere.center.set(x, y, -d)
    sphere.radius = r
    return (
      view.intersectsSphere(sphere) ||
      (dist < shadowRange.casterEnd + r && sunlight.intersectsSphere(sphere))
    )
  }
  const active: Prop[] = []
  let lastShed = -1
  const trees: Prop[] = []
  return {
    syncWake,
    // Keep impacts and tree movement, never the old style's meshes.
    snapshot: () => new Map(Array.from(lists, ([id, part]) => [id, part.items])),
    restore: stream.follow,
    // Start fading the fabric just before it crosses the rider. Keep
    // gates at the sides solid until the camera passes through them.
    gateMask: overhead.greaterThan(0).select(
      visible.greaterThan(0),
      smoothstep(-0.61, 0.39, behind)
        .mul(smoothstep(1.05, 1.89, positionWorld.x.sub(rider.x).abs()).oneMinus())
        .max(smoothstep(0.06, 1.23, behind))
        .mul(smoothstep(0.08, 1.25, eye.z.sub(rider.z)))
        .lessThanEqual(noise),
    ),
    sightLine(s: Sled, camera: T.PerspectiveCamera, isometric: boolean) {
      overhead.value = Number(isometric)
      rider.value.set(s.x, s.y + 0.98, -s.d)
      eye.value.copy(camera.position)
      const dx = eye.value.x - s.x
      const dy = eye.value.y - rider.value.y
      const dz = eye.value.z + s.d
      sightSlope.value.set(dx, isometric ? dz : dy).divideScalar(Math.max(0.1, isometric ? dy : dz))
    },
    snowHeight: (x: T.Node<'float'>, d: T.Node<'float'>) =>
      layer.bedHeight(x, d).add(displacement(x, d)),
    get props() {
      return active
    },
    reset(levelChanged: boolean) {
      if (levelChanged) {
        stream.clear()
        layer.reset()
        active.length = 0
      }
      smoke.reset()
      lastShed = -1
      for (const list of lists.values())
        for (const p of list.items) {
          p.broken = p.struck = p.brushed = false
          if (p.type === 'Spruce') resetTree(p)
          if (p.type === 'Flag') p.angle = p.tension = undefined
        }
    },
    prepare(sled: Sled, time: number) {
      stream.follow(sled.d)
      layer.follow(sled.d, lists, sled.x)
      active.length = trees.length = 0
      for (const l of lists.values())
        for (const p of l.items) {
          // The broad phase must include objects outside the field of view.
          if (!p.broken && Math.abs(p.d - sled.d) < 9 && Math.abs(p.x - sled.x) < 15) active.push(p)
          if (
            (p.type === 'Spruce' || p.type === 'Birch') &&
            Math.abs(p.x - sled.x) < 32 &&
            p.d - sled.d < 55
          )
            trees.push(p)
        }
      air.flow.update(time, sled, trees)
      sled.wind = air.flow.at(sled.x, sled.d, Math.max(0, sled.y - height(sled.x, sled.d)))
    },
    update(
      sled: Sled,
      time: number,
      dt: number,
      release: Release,
      camera?: T.PerspectiveCamera,
      sun?: T.DirectionalLight,
    ) {
      if (camera && sun) {
        camera.updateMatrixWorld()
        sun.updateMatrixWorld()
        sun.target.updateMatrixWorld()
        sun.shadow.updateMatrices(sun)
        frustum(view, camera)
        frustum(sunlight, sun.shadow.camera)
      }
      smoke.advance(dt)
      air.porch.value.w = 0
      function shed(...args: Parameters<Release>) {
        lastShed = time
        release(...args)
      }
      for (const obj of batches) obj.count = 0
      // Exponential fog transmits less than 0.1% of the light by this
      // distance. Keep streaming the full pass as the weather clears.
      const fogEnd = 2.8 / air.fogDensity.value + 20
      const limit = Math.min(sceneryEnd, fogEnd)
      for (const [i, l] of lists) {
        const start = i * length - sled.d
        if (start > horizon) {
          l.mesh.visible = false
          continue
        }
        // surface.follow only changes draw ranges once every three metres.
        if (start > 12) l.mesh.visible = true
        if (start > limit + 12) continue
        for (const p of l.margins) {
          const dist = p.d - sled.d
          if (dist < -(inGlacier ? 165 : inPark ? retain : 64) || dist >= limit) continue
          if (camera && sun && !inRange(p.x, p.y + 5 * p.scale, p.d, dist, 8 * p.scale + 2))
            continue
          const weight =
            (p.ridge ? visibility('Spruce', dist, p.scale) : fade(dist, 73, 118)) *
            fade(dist, fogEnd - 16, fogEnd)
          if (!weight) continue
          const wind = air.flow.at(p.x, p.d, 6 * p.scale)
          canopy(p, false, wind * p.scale * 0.042, 0, 1, 0, weight)
        }
        if (l.crossing) {
          const dist = l.crossing.d - sled.d
          if (dist > -retain && dist < limit) {
            const batch = heaps.Cable
            const first = batch.count
            lift(
              put,
              l.crossing,
              style === 'original' ? time : time + 0.24,
              air.flow,
              visibility('Lift', dist, 1) * fade(dist, fogEnd - 16, fogEnd),
              style !== 'original',
            )
            for (let j = first; j < batch.count; j++) {
              l.crossing.grade.toArray(batch.geometry.attributes.cableGrade.array, j * 3)
            }
          }
        }
        for (const p of l.items) {
          const dist = p.d - sled.d
          if (p.broken || dist < -(inGlacier ? 165 : inPark ? retain : 64) || dist >= limit)
            continue
          if (camera && sun && p.type !== 'Lodge') {
            const tree = p.type === 'Spruce' || p.type === 'Birch' || p.type === 'Snag'
            const height = tree
              ? p.scale * 6
              : p.type === 'Rock'
                ? (p.rock?.top ?? p.scale) * 0.5
                : 1.8 * p.scale
            const radius = tree ? 8 * p.scale + 2 : 3 + height + 1.7 * p.scale
            if (!inRange(p.x, p.y + height, p.d, dist, radius)) continue
          }
          const weight =
            fade(-dist, 105, 163) *
            visibility(p.type, dist, p.scale) *
            fade(dist, fogEnd - 16, fogEnd)
          if (!weight) continue
          const type = p.type
          const dx = Math.abs(p.x - sled.x)
          if (
            (type === 'Spruce' || type === 'Rock') &&
            dx < 29 &&
            dist < 63 &&
            Math.abs(p.x - center(p.d)) > 8.8
          ) {
            const a = p.x * 51.32 + p.d * 27.19
            const x = p.x + Math.cos(a) * 1.12
            const d = p.d + Math.sin(a) * 1.18
            const w = air.flow.at(x, d, 0.68)
            heaps.Scrub.geometry.attributes.weatherMotion.setXYZW(
              heaps.Scrub.count,
              0,
              w * 0.021,
              0,
              0,
            )
            const scale = 0.88 + 0.42 * Math.sin(a * 1.5)
            put(
              'Scrub',
              x,
              height(x, d) + 0.19,
              d,
              a,
              scale,
              scale,
              scale,
              0,
              0,
              fade(dist, 37, 63) * fade(dx, 19, 29),
            )
          }
          if (type === 'Birch' || type === 'Snag') {
            const gust = air.flow.at(p.x, p.d, 6 * p.scale)
            const bend =
              type === 'Birch' ? gust * p.scale * (0.047 + 0.011 * Math.sin(p.x + time * 2.8)) : 0
            const pine = winterForms.get(p)
            if (pine) {
              canopy(pine, false, gust * p.scale * 0.04, 0, 1, 0, weight)
              continue
            }
            const batch = heaps[type]
            batch.geometry.attributes.weatherMotion.setXYZW(batch.count, bend, 0, 0, 0)
            put(
              type,
              p.x,
              p.y,
              p.d,
              p.yaw,
              p.scale * (1 + 0.26 * Math.cos(p.d)),
              p.scale,
              p.scale,
              Math.sin(p.x * 9) * 0.092,
              0,
              weight,
            )
            continue
          }
          if (type === 'Rock' && dist < 64 && dx < 30 && Math.abs(p.x - center(p.d)) > 14) {
            const a = p.d * 19 + p.x * 35.71
            const x = p.x + Math.sin(a) * 1.58
            const d = p.d + Math.cos(a) * 1.86
            const small = 0.24 + 0.126 * Math.sin(a * 51)
            put(
              'Rock2',
              x,
              height(x, d) + 0.154,
              d,
              a,
              small * 2.7,
              small * 1.84,
              small * 2.42,
              0,
              0,
              fade(dist, 38, 64) * fade(dx, 21, 30),
            )
          }
          if (type === 'Spruce' && hasCanopy(p)) {
            const detail = branchDetail(dist, dx, p.scale)
            const near = detail > 0
            const shedNow = near && dist > 2 && dist < 30 && dx < 15 && time - lastShed > 0.36
            sway(p, air.flow, dt, shedNow ? shed : null)
            if (near && !pine) {
              if (dist > 1 && dx < 16) smoke.tree(p, dist)
              heaps.Trunk.geometry.attributes.weatherMotion.setXYZW(
                heaps.Trunk.count,
                p.bend * p.scale,
                0,
                0,
                0,
              )
              put(
                'Trunk',
                p.x,
                p.y,
                p.d,
                p.form.yaw,
                p.scale * p.form.width,
                p.scale,
                p.scale * p.form.width,
                p.form.lean,
                0,
                detail,
              )
            }
            canopy(p, near, p.bend * p.scale, p.flex * p.scale, p.charge, detail, weight)
            continue
          }
          if (type === 'Rock' && p.rock) {
            const { variant, width, rise } = p.rock
            put(type + variant, p.x, p.y, p.d, p.yaw, width, rise, width, 0, 0, weight)
            continue
          }
          if (type === 'Lodge') {
            const sill = p.y + (miniature ? 1.545 : 1.05) * p.scale
            put(type, p.x, sill, p.d, p.yaw, p.scale, p.scale * lodgeHeight, p.scale, 0, 0, weight)
            // Only one porch spill is needed. The handoff fits between
            // consecutive lodges, even on the shortest 72 m spacing.
            if (dist > -14 && dist < 56)
              air.porch.value.set(
                p.x + Math.sin(p.yaw) * 4.25 * p.scale,
                sill + 0.07,
                -p.d + Math.cos(p.yaw) * 4.25 * p.scale,
                fade(dist, 31, 56) * fade(-dist, 8, 14),
              )
            if (dist < 100) smoke.emit(p, sill, time, dist, lodgeHeight)
            continue
          }
          if (type === 'Flag') {
            const wind = air.flow.at(p.x, p.d, 2.4)
            const attrs = heaps.Flag.geometry.attributes
            attrs.weatherMotion.setXYZW(heaps.Flag.count, ...flagMotion(p, wind, dt))
            attrs.hoist.setX(heaps.Flag.count, Math.cos(p.yaw))
          }
          put(type, p.x, p.y, p.d, p.yaw, p.scale, p.scale, p.scale, 0, 0, weight)
        }
      }
      smoke.sync()
      for (const order of orderShadows) order(camera && sun ? sunlight : undefined)
      for (const obj of batches) {
        const count = obj.count
        obj.visible = count > 0
        if (!count) continue
        const attrs = obj.geometry.attributes as Record<string, T.BufferAttribute>
        uploadActive(obj.instanceMatrix, count)
        uploadActive(attrs.rangeWeight, count)
        if (attrs.cableGrade) uploadActive(attrs.cableGrade, count)
        if (attrs.hoist) uploadActive(attrs.hoist, count)
        if (attrs.weatherMotion) uploadActive(attrs.weatherMotion, count)
        if (attrs.crownForm) uploadActive(attrs.crownForm, count)
      }
    },
  }
}
