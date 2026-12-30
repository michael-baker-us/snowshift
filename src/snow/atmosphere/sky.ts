import { polySky } from './polySky.ts'
import { polyRange } from './polyRange.ts'
import type { Landscape } from './landscape.ts'
import { aurora, inversion } from './ranges.ts'
import { skyline } from './skyline.ts'
import { cloudTextures, cloudSize } from './clouds.ts'
import type { Sky } from '../rendering/renderTypes.ts'
import type { Air } from './weather.ts'
import { cloudOrigin, descentGrade } from './conditions.ts'
import * as T from 'three/webgpu'
import {
  Fn,
  If,
  Loop,
  asin,
  atan,
  cameraPosition,
  float,
  mix,
  normalize,
  positionLocal,
  positionWorld,
  screenCoordinate,
  smoothstep,
  texture,
  texture3D,
  renderGroup,
  uniform,
  vec2,
  vec3,
} from 'three/tsl'
import { lightningAtlas } from './lightning.ts'
import { lightAt, skyColors, starField } from './skyLight.ts'
import { startHours } from './day.ts'
import { mix as lerp } from '../../shared/math.ts'
import {
  lowCloud,
  highCloud,
  shadowSize,
  clearing,
  smooth,
  sunDirection,
  shadowCache,
  sunlight,
} from './cloudShadows.ts'

export function atmosphere(
  map: T.Texture,
  air: Air,
  bytes: Uint8Array<ArrayBuffer>,
  highBytes: Uint8Array<ArrayBuffer>,
  detail: T.Texture,
  {
    gpu,
    mobile,
    terrain,
    cloudDeck,
  }: {
    gpu: boolean
    mobile: boolean
    terrain: Landscape
    cloudDeck?: T.Texture | null
  },
) {
  const { style, range, angular } = terrain
  const miniature = style === 'miniature'
  const pixel = style === 'pixel'
  const poly = style === 'poly'
  const painted = style === 'painterly' || pixel
  if (pixel) {
    map.magFilter = T.NearestFilter
    map.minFilter = T.NearestMipmapNearestFilter
  }
  const stylized = !!cloudDeck
  const ridge = skyline()
  const lightning = lightningAtlas()
  const starMap = starField()
  const { field, cirrus: high } = cloudTextures(bytes, highBytes)
  high.minFilter = T.LinearMipmapLinearFilter
  high.generateMipmaps = true
  // WebKit's WebGL path pays heavily for repeated 3D texture filtering.
  // Sample fixed slices of the same volume on that backend. Each layer
  // retains its world-space intersection, lighting and wind displacement.
  const size = cloudSize(bytes)
  function slice(z: number) {
    const offset = Math.floor(size * z) * size * size
    const layer = new T.DataTexture(
      bytes.subarray(offset, offset + size * size),
      size,
      size,
      T.RedFormat,
    )
    layer.wrapS = layer.wrapT = T.RepeatWrapping
    layer.magFilter = layer.minFilter = T.LinearFilter
    layer.needsUpdate = true
    return layer
  }
  const mistField = gpu ? null : slice(0.21)
  const erosion = gpu ? null : slice(0.456)
  const density = (p: T.Node<'vec3'>) =>
    gpu ? texture3D(field, p).level(float(0)).r : texture(mistField!, p.xy).level(float(0)).r
  map.colorSpace = T.SRGBColorSpace
  map.wrapS = T.MirroredRepeatWrapping
  const material = new T.MeshBasicNodeMaterial({ side: T.BackSide, depthWrite: false, fog: false })
  const narrow = uniform(0).setGroup(renderGroup)
  const sun = uniform(sunDirection(0)).setGroup(renderGroup)
  // Each range starts under a different part of the same seamless field.
  // The shadow probe, reflections and both layers use the same origin.
  const origin = uniform(cloudOrigin(range ?? 'pass')).setGroup(renderGroup)
  const travel = air.wind.add(origin)
  const drift = travel.mul(lowCloud.speed)
  const lowTravel = vec2(drift, drift.mul(0.23))
  const highTravel = vec2(travel.mul(highCloud.speed), travel.mul(-highCloud.speed * 0.15))
  const grade = descentGrade(range ?? 'pass')
  // Every sunlit material samples the cloud shadow. Keep its program
  // reusable when the mountain changes pitch.
  const slope = uniform(grade).setGroup(renderGroup)
  const altitude = (p: T.Node<'vec3'>) => p.y.sub(p.z.mul(slope))
  const depth = (dir: T.Node<'vec3'>) => dir.y.sub(dir.z.mul(slope)).max(0.14)
  const intersect = (
    p: T.Node<'vec3'>,
    direction: T.Node<'vec3'>,
    distance: number,
    scale: number,
  ) => {
    const t = float(distance).sub(altitude(p).div(scale)).div(depth(direction))
    return p.xz.div(scale).add(direction.xz.mul(t))
  }
  const highPoint = (p: T.Node<'vec3'>, direction: T.Node<'vec3'>) =>
    intersect(p, direction, highCloud.height, highCloud.scale)
      .sub(highTravel)
      .div(vec2(highCloud.width, highCloud.depth))
      .add(vec2(highCloud.x, highCloud.z))
  const lowOffset = vec2(lowCloud.x, lowCloud.z)
  const mid = intersect(positionWorld, sun, lowCloud.base + lowCloud.thickness / 2, lowCloud.scale)
    .sub(lowTravel)
    .div(lowCloud.period)
    .add(lowOffset)
  const lookup = shadowCache(bytes, grade)
  const pair = new Uint8Array(shadowSize ** 2 * 2)
  const weight = uniform(0).setGroup(renderGroup)
  const shadow = new T.DataTexture(pair, shadowSize, shadowSize, T.RGFormat)
  shadow.wrapS = shadow.wrapT = T.RepeatWrapping
  shadow.minFilter = shadow.magFilter = T.LinearFilter
  shadow.needsUpdate = true
  const bias = uniform(0).setGroup(renderGroup)
  const upperCover = (sheet: T.Node<'float'>) => smoothstep(0.38, 0.74, sheet.sub(bias))
  const upperShadow = upperCover(texture(high, highPoint(positionWorld, sun)).r)
  const columns = texture(shadow, mid)
  const darkness = air.night
  const diskVisibility = uniform(1).setGroup(renderGroup)
  const directSky = air.cover.oneMinus().pow(2)
  const cloudLightAtGround = mix(columns.r, columns.g, weight).mul(upperShadow.mul(-0.77).add(1))
  air.sun = mix(cloudLightAtGround, 1, air.clear).mul(directSky).mul(diskVisibility)
  const starShift = uniform(0).setGroup(renderGroup)
  air.powderTint = mix(vec3(1), vec3(0.085, 0.139, 0.252), darkness)
  const colors = skyColors()
  const { horizon, zenith } = colors
  const solar = colors.solar.mul(diskVisibility).mul(directSky)
  // Under a closed ceiling most of the illumination comes from the
  // hemisphere. A strong directional fill produces false sun streaks on ice.
  const skylight = colors.diffuse.mul(0.68).mul(air.cover.mul(-0.92).add(1))
  air.light = mix(skylight, colors.direct, air.sun.mul(air.cover.oneMinus())).mul(diskVisibility)
  air.direction = sun
  air.solar = solar
  const arcLight = vec3(0.67, 0.781, 1).mul(air.flash)
  const stormShade = mix(0.73, 0.33, darkness).mul(air.storm)
  const diffuseMist = colors.diffuse.mul(vec3(0.62, 0.52, 0.43)).mul(stormShade.oneMinus())
  const mistAmount = air.cover.max(air.hazeAmount).clamp()
  air.fog = mix(colors.fog, diffuseMist, mistAmount).add(arcLight.mul(0.32))
  air.haze = mix(horizon, air.fog, mistAmount)
  air.diffuse = colors.diffuse
  // A single reflection lookup keeps the clouds moving in the gondola
  // windows and windshield without a second volume march or a cube pass.
  air.reflectedSky = (ray, peaks) => {
    const layer = mix(upperCover(texture(high, highPoint(positionWorld, ray)).r), 1, air.cover).mul(
      air.clear.oneMinus(),
    )
    const clear = mix(horizon, zenith, smoothstep(-0.07, 0.29, ray.y))
    const clouds = mix(colors.shadow.mul(1.75), air.fog, air.cover).add(
      solar.mul(sun.y.max(0).add(0.15)),
    )
    const glare = ray.dot(sun).max(0).pow(96).mul(air.warmth).mul(2.9)
    const sky = mix(clear, clouds, layer).add(solar.mul(glare)).add(arcLight)
    return mix(
      peaks
        .mul(colors.ridge)
        .mul(painted ? vec3(0.43, 0.58, 0.78) : stylized ? vec3(0.36, 0.49, 0.94) : vec3(1)),
      sky,
      smoothstep(-0.09, 0.07, ray.y),
    )
  }
  air.lampStrength = smoothstep(0.015, 0.095, sun.y).mul(-0.84).add(1).max(darkness).max(air.cover)
  const steps = gpu ? (mobile ? 9 : 15) : 5
  material.colorNode = Fn(() => {
    const dir = normalize(positionLocal).toVar()
    const elevation = asin(dir.y)
    const angle = atan(dir.x, dir.z.negate())
    // Mirror the forward landscape into the uphill hemisphere. This joins
    // the two edges of the sky behind the rider during a full camera orbit.
    const panorama = atan(dir.x, dir.z.abs())
    const skyUV = vec2(panorama.sub(starShift), dir.y)
    const stars = texture(starMap, skyUV.mul(1.15))
      .r.mul(darkness)
      .mul(smoothstep(-0.07, 0.12, dir.y))
    const curtains = range === 'aurora' ? aurora(panorama, elevation, air, high, style) : vec3(0)
    const withLightning = (
      color: T.Node<'vec3'>,
      above: T.Node<'float'>,
      curls: T.Node<'float'>,
    ) => {
      const result = color.toVar()
      If(air.flash.greaterThan(0.001), () => {
        const local = dir.xy.sub(vec2(air.strikeX, 0.043))
        const uv = local.div(vec2(0.29, 0.34)).add(0.5).clamp(0.005, 0.995)
        const bolt = texture(lightning, uv.add(air.variant).mul(0.5)).level(float(0)).r
        const corona = local.length().mul(-8.4).exp().mul(curls.mul(1.6).add(0.33))
        result.addAssign(
          arcLight.mul(corona.add(0.18).add(bolt.mul(8.5).mul(above).mul(air.flash))),
        )
      })
      return result
    }
    // High, windborne ice refracts sunlight into a 22-degree halo
    // with two sundogs. Occlude the effect behind rock and storm cloud.
    const haloLight = () => {
      const delta = dir.sub(sun)
      const r = delta.length()
      const red = r.sub(0.373).abs().mul(-81).exp()
      const blue = r.sub(0.397).abs().mul(-53).exp()
      const dogs = delta.y.abs().mul(-36).exp()
      return vec3(red, red.add(blue).mul(0.51), blue)
        .mul(dogs.mul(0.33).add(0.065))
        .mul(air.cover.oneMinus())
        .mul(air.night.oneMinus())
    }
    if (poly) {
      const vault = polySky(
        air,
        dir,
        angle,
        high,
        highPoint(cameraPosition, dir),
        diskVisibility,
        stars,
        curtains,
        range === 'cinder',
      )
      return withLightning(
        range === 'prism' ? vault.add(haloLight()) : vault,
        float(1),
        float(0.64),
      )
    }
    const y = elevation.mul(1.42).add(0.61)
    const x = panorama
      .mul(0.47)
      .add(0.415)
      .add(air.park.mul(0.036))
      .sub(narrow.mul(0.094))
      .add(cameraPosition.x.mul(0.00024))
    const radius = dir.sub(sun).length().toVar()
    const halo = smoothstep(0.01, 0.26, radius).oneMinus()
    const disk = (
      stylized
        ? smoothstep(painted ? 0.018 : 0.015, painted ? 0.021 : 0.016, radius)
        : smoothstep(0.008, 0.0105, radius)
    ).oneMinus()
    const deck = depth(dir)
    const height = altitude(cameraPosition).div(lowCloud.scale)
    const eye = cameraPosition.xz.div(lowCloud.scale).sub(lowTravel)
    // The angular panoramas share the projection in art/ranges.py. The
    // valley uses wider hand-composed plates, with a separate crop for toys.
    // The two 3:1 panoramas have a wider central field and finer detail
    // than the procedural ridgelines. Wrap the flanks as the view turns,
    // keeping the glacial trough or the sea arch in the portrait frame.
    const trial = range === 'crown' || range === 'prism'
    const plateUV = trial
      ? vec2(
          atan(dir.x.mul(range === 'prism' ? 2.14 : 1.68), dir.z.abs())
            .div(Math.PI)
            .add(0.5)
            .add(
              dir.z.abs().mul(cameraPosition.x.mul(0.00018).add(range === 'crown' ? 0.064 : 0.037)),
            ),
          elevation
            .add(range === 'crown' ? 0.458 : 0.465)
            .div(0.668)
            .clamp(),
        )
      : angular
        ? vec2(
            panorama.add(cameraPosition.x.mul(0.00021)).add(air.park.mul(0.074)).div(3.28).add(0.5),
            elevation.add(0.41).div(0.68).clamp(),
          )
        : miniature
          ? vec2(x.sub(0.321).mul(1.498).add(0.482), y.mul(1.906).sub(0.279))
          : stylized
            ? vec2(x.add(0.08), y.mul(1.06).add(0.036))
            : vec2(x, y)
    const plate = texture(map, plateUV)
    const edge = y.sub(texture(ridge, vec2(x, 0.5)).r)
    const masked = angular || stylized
    const above = masked ? plate.a.oneMinus() : smoothstep(0.002, 0.081, edge)
    const cover = (masked ? above : smoothstep(-0.074, 0.07, edge)).mul(air.clear.oneMinus())
    const rock = plate.rgb
    const highlights = smoothstep(0.18, 0.7, rock.r).mul(smoothstep(0.18, 0.46, y))
    const lit = rock.mul(colors.ridge)
    let mountains
    if (trial) {
      const depth = smoothstep(-0.48, -0.13, elevation).oneMinus()
      const pigment = rock.mul(stylized ? vec3(0.79, 0.83, 0.9) : vec3(0.92, 0.98, 1))
      mountains = pigment
        .mul(colors.ridge)
        .add(solar.mul(highlights).mul(0.065))
        .add(colors.fog.mul(depth.mul(0.24).add(0.043)))
    } else if (angular && stylized) {
      // Keep local pigment in the shadows. Let the Cinder alpenglow
      // cool towards slate at noon or under the moon.
      const pigment =
        range === 'cinder'
          ? mix(
              vec3(rock.dot(vec3(0.28, 0.61, 0.11))).mul(vec3(0.68, 0.81, 1)),
              rock,
              smoothstep(0.034, 0.13, sun.y)
                .oneMinus()
                .mul(darkness.oneMinus())
                .mul(air.cover.oneMinus()),
            )
          : rock
      const haze = smoothstep(-0.36, -0.12, elevation).oneMinus()
      const ink = miniature ? vec3(0.64, 0.67, 0.78) : vec3(0.74, 0.77, 0.9)
      mountains = pigment
        .mul(ink)
        .mul(colors.ridge)
        .add(solar.mul(highlights).mul(range === 'cinder' ? 0.14 : 0.085))
        .add(colors.fog.mul(haze.mul(0.54).add(0.04)))
    } else if (range) {
      mountains = lit
        .mul(range === 'cinder' ? vec3(1.67, 0.98, 0.94) : vec3(1))
        .add(colors.fog.mul(smoothstep(-0.31, -0.07, elevation).oneMinus().mul(0.7).add(0.12)))
        .add(solar.mul(highlights).mul(range === 'cinder' ? 0.53 : 0.087))
    } else if (miniature) {
      mountains = lit
        .mul(vec3(0.374, 0.627, 0.768))
        .mul(air.warmth.mul(0.29).add(0.61))
        .add(colors.fog.mul(smoothstep(0.156, 0.392, y).oneMinus().mul(0.133).add(0.019)))
    } else {
      mountains = lit
        .mul(painted ? vec3(0.43, 0.58, 0.78) : vec3(1))
        .mul(air.warmth.mul(0.41).add(0.65))
        .add(solar.mul(highlights).mul(0.25).mul(air.warmth))
    }

    // Cirrus has a finer, sheared edge and a lit and shaded side.
    const highUV = highPoint(cameraPosition, dir)
    const coarseSheet = texture(high, highUV).r
    const wisps = texture(high, highUV.mul(4.8).add(vec2(air.wind.mul(0.00049), 0))).r.sub(0.5)
    const strokes = painted
      ? texture(high, vec2(highUV.x.mul(2.3), highUV.y.mul(7).add(highUV.x.mul(3)))).r.sub(0.5)
      : float(0)
    const cloud = coarseSheet.add(wisps.mul(0.24)).add(strokes.mul(0.38))
    const opacity = mix(upperCover(cloud), 1, air.cover).mul(air.clear.oneMinus())
    const silver = smoothstep(0.32, 0.51, cloud.sub(bias)).mul(
      smoothstep(0.51, 0.72, cloud.sub(bias)).oneMinus(),
    )
    const highShade = coarseSheet.sub(texture(high, highUV.add(sun.xz.mul(0.006))).r)
    const gradient = smoothstep(0.43, float(0.82).sub(bias), y)
    const clearBand = smoothstep(0.4, float(1.14).sub(bias), y)
    let blue = mix(horizon, zenith, mix(gradient, clearBand, air.clear))
    if (painted) {
      // A clear afternoon still needs a painted sky. Use the angular deck
      // as a source of pigment, without painting clouds over the clear sun.
      const sweep = texture(
        high,
        vec2(panorama.mul(0.62), elevation.mul(3.7).sub(panorama.mul(1.45))),
      ).r
      const brush = sweep.sub(0.5).add(strokes.mul(0.34))
      const wash = pixel ? brush.mul(6).floor().div(6) : brush
      const band = clearBand.add(wash.mul(0.208)).clamp()
      const cobalt = mix(horizon.mul(vec3(0.61, 0.91, 1.09)), zenith, band)
      blue = mix(blue, cobalt, air.clear.mul(darkness.oneMinus()))
    }
    const forward = radius.mul(-5.25).exp()
    const noon = bias.mul(4.3).oneMinus()
    const glow = solar.mul(forward.pow(2).mul(1.11).add(halo.pow(6).mul(1.1))).mul(noon)
    // Keep partial transmission through thinner regions of the high deck.
    const sunDisc = mix(solar, vec3(1), 0.37).mul(
      disk.mul(17).add(radius.mul(-67).exp().mul(1.8).mul(noon)),
    )
    const lunar = dir.xy.sub(sun.xy)
    const maria = texture(high, lunar.mul(6.7).add(0.21)).r
    const moonDisc = vec3(0.88, 0.934, 1).mul(
      smoothstep(0.012, 0.014, radius)
        .oneMinus()
        .mul(maria.mul(2.25).add(0.62))
        .add(radius.mul(-61).exp().mul(0.69)),
    )
    const discLight = mix(sunDisc, moonDisc, darkness).mul(diskVisibility).mul(directSky)
    const clear = blue
      .add(glow)
      .add(vec3(0.8, 0.87, 1).mul(stars))
      .add(curtains)
    const core = colors.shadow.mul(smoothstep(0.46, 0.84, cloud).mul(-0.65).add(1.35))
    const edges = silver.mul(highShade.mul(1.85).add(0.93).max(0)).mul(forward.mul(4.5).add(0.31))
    const cloudLight = core.add(solar.mul(edges.add(forward.mul(0.36)).add(bias.mul(3.35))))
    const vault = mix(clear, cloudLight, opacity).add(discLight.mul(opacity.mul(-0.77).add(1)))
    // Clouds between the sun and valley carve light into shafts. Sample
    // on a short arc about the solar direction so the gap moves with the
    // same upper cloud deck. Fade the rays out in the foreground.
    const ray = dir.xz.sub(sun.xz).add(vec2(0.0001, dir.y.sub(sun.y)))
    const gate = highPoint(cameraPosition, sun)
    const slit = texture(high, gate.add(normalize(ray).mul(0.034))).r
    const rays = smoothstep(0.31, 0.64, slit)
      .oneMinus()
      .mul(smoothstep(0.02, 0.19, y))
      .mul(smoothstep(0.435, 0.61, y).oneMinus())
      .mul(smoothstep(0.055, 0.46, radius).oneMinus())
    const sky = mix(mountains, vault, above)
      .add(solar.mul(rays).mul(air.clear.oneMinus()).mul(0.21).mul(air.warmth))
      .toVar()
    const scatter = vec3(0).toVar()
    const through = float(1).toVar()
    // Dither the ray march only. A fixed slice has a single altitude.
    const jitter = gpu
      ? texture(detail, screenCoordinate.div(256)).level(float(0)).a.sub(0.5).mul(0.14).add(0.5)
      : float(0.5)
    If(cover.greaterThan(0.001), () => {
      const sampleLayer = (i: T.Node<'float'>, layer?: T.Texture) => {
        const h = i.add(jitter).div(steps)
        const t = h.mul(lowCloud.thickness).add(lowCloud.base).sub(height).div(deck)
        const uv = eye.add(dir.xz.mul(t)).div(lowCloud.period).add(lowOffset)
        const p = vec3(uv, h.mul(0.148).add(0.29)).toVar()
        const coarse = gpu ? density(p) : texture(layer!, p.xy).level(float(0)).r
        const finePoint = p.mul(4).add(vec3(0.07, 0, 0))
        const fine = gpu ? density(finePoint) : texture(erosion!, finePoint.xy).level(float(0)).r
        const mass = smoothstep(
          0.49,
          0.82,
          coarse
            .sub(bias)
            .add(air.cover.mul(0.13))
            .add(fine.sub(0.5).mul(0.18))
            .sub(h.sub(0.5).mul(h.sub(0.5)).mul(0.98)),
        )
        const alpha = mass
          .mul(cover)
          .mul(-lowCloud.extinction / steps)
          .div(deck)
          .exp()
          .oneMinus()
        // A short step toward the sun reveals bright edges and shaded cores.
        const light = gpu
          ? density(p.add(vec3(sun.xz.mul(0.047), 0.016)))
          : texture(layer!, p.xy.add(sun.xz.mul(0.047))).level(float(0)).r
        const rim = smoothstep(0.35, 0.79, light).oneMinus()
        const warm = solar.mul(forward.mul(1.55).add(0.19).add(bias.mul(6.75)))
        const lining = warm.mul(rim.mul(1.76).add(0.083))
        const shade = colors.shadow.mul(h.mul(0.71).add(0.36).add(rim.mul(0.64)))
        scatter.addAssign(shade.add(lining).mul(alpha).mul(through))
        through.mulAssign(alpha.oneMinus())
      }
      if (gpu) Loop(steps, ({ i }) => sampleLayer(float(i)))
      else
        for (let i = 0; i < steps; i++)
          sampleLayer(float(i), slice(0.29 + (0.148 * (i + 0.5)) / steps))
    })
    // Cold low cloud lies in front of the lower slopes. A nearer layer
    // moves more quickly across the peaks and responds to the rider's path.
    const bank = vec3(
      cameraPosition.xz
        .mul(0.46)
        .add(dir.xz.mul(265))
        .add(vec2(0, elevation.mul(133)))
        .sub(lowTravel)
        .div(398),
      y.mul(0.74),
    )
    const curls = density(bank).add(
      density(bank.mul(3.8).add(vec3(0, air.wind.mul(0.0012), 0)))
        .sub(0.5)
        .mul(0.24),
    )
    const fog = smoothstep(0.36, 0.83, curls)
      .mul(smoothstep(0.02, 0.27, y))
      .mul(smoothstep(0.29, 0.59, y).oneMinus())
    const mist = mix(colors.fog.mul(1.83), horizon, halo)
    // The illustrated peaks are near enough to pierce the low cloud bank.
    const clearPeak = stylized ? above.oneMinus().mul(air.cover.oneMinus()).mul(0.92) : float(0)
    const daylight = stylized
      ? disk
          .mul(miniature ? 9.6 : 4.3)
          .add(radius.mul(-21).exp().mul(0.96))
          .mul(solar)
          .mul(above)
          .mul(through.mul(0.73).add(0.27))
          .mul(opacity.mul(-0.68).add(1))
          .mul(darkness.oneMinus())
      : vec3(0)
    let layers = mix(sky.mul(through).add(scatter), sky, clearPeak)
    if (cloudDeck) {
      // Give the illustrated deck a slow traverse and let the same moving
      // cirrus field that shades the piste break up its painted edges.
      const drift = travel.mul(0.00043).sub(cameraPosition.x.mul(0.00018))
      const u = panorama
        .mul(miniature ? 1.146 : 0.54)
        .add(miniature ? 0.319 : 0.461)
        .sub(drift)
        .add(coarseSheet.sub(0.5).mul(0.039))
        .sub(narrow.mul(0.094))
      const v = elevation
        .mul(miniature ? 2.788 : 2.29)
        .add(miniature ? 0.137 : 0.32)
        .add(wisps.mul(0.036))
        .add(coarseSheet.sub(0.5).mul(0.097))
      // Reflect the underside of the painted deck below the horizon. A
      // clamped bottom texel would stretch into vertical stripes in a valley.
      const color = texture(cloudDeck, vec2(u, v.abs().clamp())).rgb
      const sunrise = smoothstep(-0.07, 0.017, sun.y)
        .mul(smoothstep(0.062, 0.169, sun.y).oneMinus())
        .mul(darkness.oneMinus())
      const paintedClouds = mix(
        vec3(color.dot(vec3(0.22, 0.7, 0.08))).mul(vec3(0.52, 0.77, 1.18)),
        color.mul(mix(vec3(1), horizon.mul(vec3(1.16, 1.94, 3.12)), 0.43)),
        sunrise.mul(miniature ? 0.959 : 0.79),
      )
      const mask = above
        .mul(air.clear.oneMinus())
        .mul(air.cover.oneMinus())
        .mul(darkness.oneMinus())
        .mul(smoothstep(0.84, 1.16, v).oneMinus())
        .mul(smoothstep(-0.115, 0.02, sun.y))
      const scattering = paintedClouds
        .mul(through.mul(0.38).add(0.4))
        .add(scatter.mul(0.154))
        .add(vec3(0.016, 0.021, 0.025))
      if (miniature) {
        const lit = mix(scattering, vec3(scattering.dot(vec3(0.24, 0.64, 0.12))), 0.32).add(
          vec3(0.011, 0.017, 0.019).mul(sunrise),
        )
        layers = mix(
          layers,
          lit
            .mul(mix(vec3(1), vec3(0.559, 0.769, 1.029), smoothstep(0.113, 0.26, elevation)))
            .add(vec3(0.819, 0.319, 0.084).mul(radius.mul(-14).exp()).mul(sunrise)),
          mask.mul(0.989),
        )
      } else layers = mix(layers, scattering, mask.mul(0.968))
    }
    const skyView =
      range === 'cloudbreak'
        ? inversion(dir, layers.add(daylight), air, high, style)
        : layers.add(daylight)
    const view = mix(
      range === 'prism' ? skyView.add(haloLight().mul(above)) : skyView,
      mist,
      fog.mul(0.42).mul(air.clear.oneMinus()),
    )
    // Wind-sheared scud below the high cloud layer. Valley fog softens
    // the skyline progressively before it reaches the overhead deck.
    const cloudBase = colors.diffuse.mul(vec3(0.27, 0.255, 0.238))
    const breaks = smoothstep(0.24, 0.79, curls.mul(0.64).add(cloud.mul(0.36)))
    const ceiling = cloudBase.mul(breaks.mul(-1.19).add(1.69)).mul(air.storm.mul(-0.66).add(1))
    const overValley = elevation.add(curls.sub(0.5).mul(0.16))
    const bankDepth = smoothstep(-0.145, 0.22, overValley).mul(-0.66).add(1)
    const obscured = mix(view, ceiling, air.cover.mul(0.77).mul(above))
    const result = mix(obscured, air.fog, air.hazeAmount.mul(bankDepth))
    return withLightning(result, above, curls)
  })()
  const sky = new T.Mesh(new T.SphereGeometry(340, 48, 24), material)
  // Opaque terrain and foliage can reject hidden sky fragments early.
  sky.renderOrder = 10
  if (poly) sky.add(polyRange(air, range))
  let lastHour: number,
    bearing: number,
    aspect: number,
    shadowed: boolean,
    tile: Uint8Array<ArrayBuffer>,
    next: Uint8Array<ArrayBuffer>
  const resize = (portrait: number) => {
    narrow.value = portrait
  }
  const tint = new T.Vector3()
  const setLighting = (hour = startHours.golden) => {
    // Run the park diagonally across the solar arc. Side light reveals
    // the snow profile and keeps the landing clear of the sun disk.
    const heading = air.park.value ? -0.52 + 0.34 * narrow.value : 0
    const needsShadows = air.clear.value < 1 && air.cover.value < 1
    if (
      lastHour === hour &&
      aspect === narrow.value &&
      heading === bearing &&
      shadowed === needsShadows
    )
      return
    shadowed = needsShadows
    bearing = heading
    origin.value = cloudOrigin(air.park.value ? 'park' : (range ?? 'pass'))
    lastHour = hour
    aspect = narrow.value
    const arc = stylized ? aspect * 1.23 : aspect
    const lift = miniature ? 0.033 * aspect : 0
    sunDirection(arc, hour, sun.value, bearing, lift)
    lightAt(hour, colors)
    if (range === 'crown') {
      const day = 1 - smooth(5.2, 8, Math.abs(hour - 12))
      colors.zenith.value.lerp(tint.set(0.007, 0.066, 0.43), day * 0.58)
      colors.horizon.value.lerp(tint.set(0.17, 0.57, 1.04), day * 0.48)
      colors.direct.value.x *= 1 + 0.22 * day
      colors.shadow.value.z += 0.097 * day
      colors.fog.value.x *= 1 - 0.26 * day
    } else if (range === 'prism') {
      const day = 1 - smooth(5, 8.4, Math.abs(hour - 12))
      colors.zenith.value.lerp(tint.set(0.006, 0.115, 0.19), day * 0.61)
      colors.horizon.value.lerp(tint.set(0.56, 0.86, 0.94), day * 0.68)
      colors.direct.value.z *= 1 + 0.14 * day
    } else if (range === 'aurora') {
      const night = smooth(7, 9, Math.abs(hour - 12))
      colors.horizon.value.lerp(tint.set(0.014, 0.053, 0.123), night)
      colors.diffuse.value.y += night * 0.065
      colors.fog.value.y += night * 0.048
    } else if (range === 'cinder') {
      const evening = smooth(15, 17.4, hour) * (1 - smooth(18.4, 19.8, hour))
      colors.horizon.value.lerp(tint.set(1.12, 0.194, 0.083), evening)
      colors.zenith.value.lerp(tint.set(0.059, 0.019, 0.148), evening)
      colors.direct.value.y *= 1 - evening * 0.28
      colors.direct.value.z *= 1 - evening * 0.41
      colors.fog.value.x += evening * 0.19
      colors.shadow.value.x += evening * 0.22
    }
    darkness.value = smooth(6.95, 9.3, Math.abs(hour - 12))
    diskVisibility.value = smooth(-0.118, -0.066, sun.value.y)
    starShift.value = (hour < 12 ? hour : hour - 24) * 0.024
    bias.value = clearing(sun.value)
    if (!shadowed) return
    const maps = lookup(hour, arc, bearing, lift)
    weight.value = maps.mix
    if (maps.a === tile) return
    tile = maps.a
    next = maps.b
    for (let i = 0; i < tile.length; i++) {
      pair[i * 2] = tile[i]
      pair[i * 2 + 1] = next[i]
    }
    shadow.needsUpdate = true
  }
  const update = (camera: T.PerspectiveCamera) => {
    sky.position.copy(camera.position)
    if (!shadowed) return air.clear.value
    const direct = sunlight(
      bytes,
      highBytes,
      camera.position,
      sun.value,
      air.wind.value + origin.value,
      tile,
      next,
      weight.value,
      grade,
    )
    return lerp(direct, 1, air.clear.value) * (1 - air.cover.value) ** 2
  }
  return Object.assign(sky, { resize, setLighting, update, sun }) satisfies Sky
}
