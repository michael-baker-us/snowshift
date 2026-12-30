import { stylizedMaterials } from './stylizedMaterials.ts'
import { mountainLimit } from '../terrain/trails.ts'
import type { ArtStyle } from '../../shared/art.ts'
import { villageMaterial } from './village.ts'
import type { Maps } from '../rendering/renderTypes.ts'
import type { Air } from '../atmosphere/weather.ts'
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
  screenSize,
  cameraProjectionMatrix,
  modelViewMatrix,
  renderGroup,
  uniform,
} from 'three/tsl'
import { cableRadius } from './lift.ts'
import { gateFabric } from './gates.ts'
import { surfaces } from './materials.ts'
import { pisteOffsets } from '../terrain/course.ts'
import { shadowRange } from '../rendering/shadows.ts'
import { horizon } from './visibility.ts'
import type { snow } from '../surface/snowMaterial.ts'

export function forestMaterials(
  ground: ReturnType<typeof snow>['material'],
  atlas: T.Texture,
  air: Air,
  detail: T.Texture,
  peaks: T.Texture,
  maps: Maps | null,
  style: ArtStyle,
) {
  const miniature = style === 'miniature'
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
  const overhead = uniform(0).setGroup(renderGroup)
  const rider = uniform(new T.Vector3()).setGroup(renderGroup)
  const eye = uniform(new T.Vector3()).setGroup(renderGroup)
  const sightSlope = uniform(new T.Vector2()).setGroup(renderGroup)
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
  const sides = mix(wideSides, narrowSides, air.park)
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
  // Hold a continuous silhouette when the cable projects to less than a
  // pixel. Expand only the tube radius so the curve still meets every grip.
  const view = modelViewMatrix.mul(vec4(positionLocal, 1))
  const clipW = cameraProjectionMatrix.mul(view).w
  const scaleY = cameraProjectionMatrix.mul(vec4(0, 1, 0, 0)).y
  const pixelRadius = clipW.mul(1.42).div(scaleY.mul(screenSize.y))
  const expand = pixelRadius.min(0.24).sub(cableRadius(style)).max(0)
  wire.positionNode = positionLocal.add(normalGeometry.mul(expand))
  if (miniature) {
    const cable = texture(detail, positionGeometry.xy.mul(0.12)).a
    wire.emissiveNode = vec3(2.68, 1.72, 1.23)
      .mul(air.sun)
      .mul(cable)
      .mul(smoothstep(0.092, 0.81, normalGeometry.y))
  }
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

  return {
    prop,
    coach,
    glazing,
    stone,
    trunk,
    winterWood,
    cloth,
    foliage,
    wire,
    pine,
    village,
    overhead,
    rider,
    eye,
    sightSlope,
  }
}
