import { polySky } from './polySky.ts'
import { polyRange } from './polyRange.ts'
import type { Landscape } from '../landscape.ts'
import { aurora, inversion } from './ranges.ts'
import { skyline } from '../../shared/skyline.ts'
import { cloudTextures, cloudSize as size, cirrusSize as highSize } from '../../shared/clouds.ts'
import type { Sky } from '../renderTypes.ts'
import type { Air } from './weather.ts'
import { cloudGrade, cloudOrigin, mountainGrade } from './conditions.ts'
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
  uniform,
  vec2,
  vec3,
} from 'three/tsl'
import { lightningAtlas } from '../../shared/lightning.ts'
import { lightAt, skyColors, starField } from '../../shared/skyLight.ts'
import { startHours } from './day.ts'
import { mix as lerp, smooth as smoothUnit } from '../../shared/math.ts'

// Distances are in cloud-space metres. The layers move at different
// scales for parallax. The apparent horizon stays below the winter sun.
const base = 136,
  thickness = 36,
  period = 624
const lowScale = 3.8,
  highScale = 6
const upperHeight = 282,
  upperWidth = 1600,
  upperDepth = 2360
const lowX = 0.2314,
  lowZ = 0.2849,
  highX = 0.6281,
  highZ = 0.6128
const lowSpeed = 0.65,
  highSpeed = 0.83
const extinction = 1.48
const shadowSize = 96
const skyDepth = (sun: T.Vector3) => Math.max(0.14, sun.y - mountainGrade * sun.z)
// Clearer weather under the high midday sun.
const clearing = (sun: T.Vector3) => smooth(0.048, 0.094, sun.y) * 0.13
const smooth = (a: number, b: number, x: number) => {
  return smoothUnit((x - a) / (b - a))
}

// Match GPU repeat wrapping and trilinear filtering when baking the tile.
// Resolve the wrapping once per axis, outside the eight texel reads.
function bilinear(
  bytes: Uint8Array<ArrayBuffer>,
  p: number,
  i: number,
  j: number,
  a: number,
  b: number,
  u: number,
  v: number,
) {
  return lerp(
    lerp(bytes[p + a + i], bytes[p + a + j], u),
    lerp(bytes[p + b + i], bytes[p + b + j], u),
    v,
  )
}

export function cloudSample(
  bytes: Uint8Array<ArrayBuffer>,
  x: number,
  y: number,
  z: number,
  n = size,
) {
  const u = (x - Math.floor(x)) * n + n - 0.5
  const v = (y - Math.floor(y)) * n + n - 0.5
  const i = Math.floor(u) % n,
    j = (i + 1) % n
  const a = Math.floor(v) % n,
    b = (a + 1) % n
  const w = (z - Math.floor(z)) * n + n - 0.5
  const k = bytes.length === n * n ? 0 : Math.floor(w) % n
  const bottom = bilinear(
    bytes,
    k * n * n,
    i,
    j,
    a * n,
    b * n,
    u - Math.floor(u),
    v - Math.floor(v),
  )
  if (bytes.length === n * n) return bottom / 255
  const top = bilinear(
    bytes,
    ((k + 1) % n) * n * n,
    i,
    j,
    a * n,
    b * n,
    u - Math.floor(u),
    v - Math.floor(v),
  )
  return lerp(bottom, top, w - Math.floor(w)) / 255
}
// A low winter arc framed by the pass. Both lights travel left to right.
// Hand off the one shadow camera while both disks are behind the peaks.
export function sunDirection(
  narrow: number,
  hour = startHours.golden,
  result = new T.Vector3(),
  bearing = 0,
  lift = 0,
) {
  const t = hour - 12
  const distance = Math.abs(t)
  const phase = (t * Math.PI) / 12
  const reach = 0.34 - 0.2 * narrow
  const peak = 0.092 + narrow * 0.075
  const solarHeight =
    distance <= 6
      ? peak * Math.tanh((Math.cos(phase) * 0.22) / peak)
      : Math.max(-0.12, Math.cos(phase) * 0.32)
  const moonTime = t - Math.sign(t) * 12
  const moonHeight = Math.max(-0.12, 0.075 - 0.016 * moonTime ** 2)
  const night = smooth(7.5, 8.5, distance)
  const azimuth = bearing + reach * lerp(Math.sin(phase), Math.sin((moonTime * Math.PI) / 8), night)
  const elevation = lerp(solarHeight, moonHeight, night)
  result.set(Math.sin(azimuth), elevation, -Math.cos(azimuth)).normalize()
  if (lift) {
    result.y += lift * smooth(-0.02, 0.03, result.y)
    result.normalize()
  }
  return result
}

// Integrate the column through a point on the mid-plane. The column is
// periodic, including the erosion octave, so one small tile covers the pass.
function transmission(bytes: Uint8Array<ArrayBuffer>, sun: T.Vector3, u: number, v: number) {
  const depth = skyDepth(sun)
  const bias = clearing(sun)
  let mass = 0
  const n = 12
  for (let i = 0; i < n; i++) {
    const h = (i + 0.5) / n
    const offset = ((h - 0.5) * thickness) / (depth * period)
    const x = u + sun.x * offset,
      z = v + sun.z * offset,
      w = h * 0.148 + 0.29
    const field = cloudSample(bytes, x, z, w) - bias - (h - 0.5) ** 2 * 0.98
    // Even the densest erosion sample can only add 0.09.
    if (field <= 0.4) continue
    const fine = cloudSample(bytes, x * 4 + 0.07, z * 4, w * 4)
    mass += smooth(0.49, 0.82, field + 0.18 * (fine - 0.5))
  }
  return Math.exp((-mass * extinction) / (depth * n))
}

export function bakeShadow(
  bytes: Uint8Array<ArrayBuffer>,
  sun: T.Vector3,
  tile = new Uint8Array(shadowSize ** 2),
  start = 0,
  end = shadowSize,
) {
  for (let i = start * shadowSize; i < end * shadowSize; i++) {
    const u = ((i % shadowSize) + 0.5) / shadowSize
    const v = (Math.floor(i / shadowSize) + 0.5) / shadowSize
    tile[i] = Math.round(255 * transmission(bytes, sun, u, v))
  }
  return tile
}

// Blend adjacent half-hour shadow maps while the actual projection and
// lighting move every frame. Prefetch the next map several rows at a time.
// Only the current aspect's maps survive a rotation (432 KiB maximum).
export function shadowCache(bytes: Uint8Array<ArrayBuffer>) {
  const maps = new Map<number, Uint8Array<ArrayBuffer>>()
  let aspect: number,
    bearing: number,
    lift: number,
    lastHour = 0,
    filling: { index: number; tile: Uint8Array<ArrayBuffer>; sun: T.Vector3; row: number } | null =
      null
  function get(slot: number, rows = shadowSize) {
    const index = slot % 48
    if (maps.has(index)) return maps.get(index)!
    if (filling?.index !== index) {
      filling = {
        index,
        tile: new Uint8Array(shadowSize ** 2),
        sun: sunDirection(aspect, index / 2, undefined, bearing, lift),
        row: 0,
      }
    }
    const { tile, sun, row } = filling
    filling.row = Math.min(row + rows, shadowSize)
    bakeShadow(bytes, sun, tile, row, filling.row)
    if (filling.row === shadowSize) {
      maps.set(index, tile)
      filling = null
    }
    return tile
  }
  return (hour: number, narrow: number, heading = 0, raise = 0) => {
    if (aspect !== narrow || bearing !== heading || lift !== raise) {
      bearing = heading
      aspect = narrow
      lift = raise
      lastHour = hour
      maps.clear()
      filling = null
    }
    const slot = Math.floor(hour * 2)
    const a = get(slot),
      b = get(slot + 1)
    // A 30-second day on a phone can have fewer than 20 frames per
    // half hour. Spread the next tile over those frames, including midnight.
    const step = (hour - lastHour + 24) % 24
    get(slot + 2, Math.max(4, Math.min(14, Math.ceil(2 * shadowSize * step) + 1)))
    lastHour = hour
    return { a, b, mix: hour * 2 - slot }
  }
}

// The camera probe and surface shaders intersect the very same two layers.
export function sunlight(
  bytes: Uint8Array<ArrayBuffer>,
  highBytes: Uint8Array<ArrayBuffer>,
  camera: T.Vector3,
  sun: T.Vector3,
  wind: number,
  tile?: Uint8Array<ArrayBuffer>,
  next = tile,
  weight = 0,
  grade = mountainGrade,
) {
  const depth = skyDepth(sun)
  const height = camera.y - grade * camera.z
  const t = (base + thickness / 2 - height / lowScale) / depth
  const x = (camera.x / lowScale + sun.x * t - wind * lowSpeed) / period + lowX
  const z = (camera.z / lowScale + sun.z * t - wind * lowSpeed * 0.23) / period + lowZ
  const low = tile
    ? lerp(
        cloudSample(tile, x, z, 0, shadowSize),
        cloudSample(next ?? tile, x, z, 0, shadowSize),
        weight,
      )
    : transmission(bytes, sun, x, z)
  const far = (upperHeight - height / highScale) / depth
  const u = (camera.x / highScale + sun.x * far - wind * highSpeed) / upperWidth + highX
  const v = (camera.z / highScale + sun.z * far + wind * highSpeed * 0.15) / upperDepth + highZ
  const sheet = cloudSample(highBytes, u, v, 0, highSize)
  return low * (1 - 0.77 * smooth(0.38, 0.74, sheet - clearing(sun)))
}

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
  const narrow = uniform(0)
  const sun = uniform(sunDirection(0))
  // Each range starts under a different part of the same seamless field.
  // The shadow probe, reflections and both layers use the same origin.
  const origin = uniform(cloudOrigin(range ?? 'pass'))
  const travel = air.wind.add(origin)
  const drift = travel.mul(lowSpeed)
  const lowTravel = vec2(drift, drift.mul(0.23))
  const highTravel = vec2(travel.mul(highSpeed), travel.mul(-highSpeed * 0.15))
  // Ray elevation and ground elevation have different reference planes
  // on Glacier Run. Never let the circuit overtake the cloud layers.
  const grade = cloudGrade(range ?? 'pass')
  const altitude = (p: T.Node<'vec3'>) => p.y.sub(p.z.mul(grade))
  const depth = (dir: T.Node<'vec3'>) => dir.y.sub(dir.z.mul(mountainGrade)).max(0.14)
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
    intersect(p, direction, upperHeight, highScale)
      .sub(highTravel)
      .div(vec2(upperWidth, upperDepth))
      .add(vec2(highX, highZ))
  const lowOffset = vec2(lowX, lowZ)
  const mid = intersect(positionWorld, sun, base + thickness / 2, lowScale)
    .sub(lowTravel)
    .div(period)
    .add(lowOffset)
  const lookup = shadowCache(bytes)
  const pair = new Uint8Array(shadowSize ** 2 * 2)
  const weight = uniform(0)
  const shadow = new T.DataTexture(pair, shadowSize, shadowSize, T.RGFormat)
  shadow.wrapS = shadow.wrapT = T.RepeatWrapping
  shadow.minFilter = shadow.magFilter = T.LinearFilter
  shadow.needsUpdate = true
  const bias = uniform(0)
  const upperCover = (sheet: T.Node<'float'>) => smoothstep(0.38, 0.74, sheet.sub(bias))
  const upperShadow = upperCover(texture(high, highPoint(positionWorld, sun)).r)
  const columns = texture(shadow, mid)
  const darkness = air.night
  const diskVisibility = uniform(1)
  const directSky = air.cover.oneMinus().pow(2)
  const cloudLightAtGround = mix(columns.r, columns.g, weight).mul(upperShadow.mul(-0.77).add(1))
  air.sun = mix(cloudLightAtGround, 1, air.clear).mul(directSky).mul(diskVisibility)
  const starShift = uniform(0)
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
    const clouds = mix(colors.shadow.mul(1.75), air.fog, air.cover)
      .add(solar.mul(sun.y.max(0).add(0.15)))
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
      return withLightning(vault, float(1), float(0.64))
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
    const height = altitude(cameraPosition).div(lowScale)
    const eye = cameraPosition.xz.div(lowScale).sub(lowTravel)
    // The angular panoramas share the projection in art/ranges.py. The
    // valley uses wider hand-composed plates, with a separate crop for toys.
    const plateUV = angular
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
    if (angular && stylized) {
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
        const t = h.mul(thickness).add(base).sub(height).div(deck)
        const uv = eye.add(dir.xz.mul(t)).div(period).add(lowOffset)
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
          .mul(-extinction / steps)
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
    const view = mix(skyView, mist, fog.mul(0.42).mul(air.clear.oneMinus()))
    // Wind-sheared scud below the high cloud layer. Valley fog softens
    // the skyline progressively before it reaches the overhead deck.
    const cloudBase = colors.diffuse.mul(vec3(0.27, 0.255, 0.238))
    const breaks = smoothstep(0.24, 0.79, curls.mul(0.64).add(cloud.mul(0.36)))
    const ceiling = cloudBase
      .mul(breaks.mul(-1.19).add(1.69))
      .mul(air.storm.mul(-0.66).add(1))
    const overValley = elevation.add(curls.sub(0.5).mul(0.16))
    const bankDepth = smoothstep(-0.145, 0.22, overValley).mul(-0.66).add(1)
    // Glacier's flat lakes put the far treeline at eye level. Match the
    // fogged trees to their backdrop before the peaks emerge above them.
    const valley = range === 'glacier'
      ? smoothstep(0.006, 0.204, overValley).oneMinus().mul(mistAmount)
      : float(0)
    const obscured = mix(view, ceiling, air.cover.mul(0.77).mul(above))
    const result = mix(obscured, air.fog, air.hazeAmount.mul(bankDepth).max(valley))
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
    origin.value = cloudOrigin(air.park.value ? 'park' : range ?? 'pass')
    lastHour = hour
    aspect = narrow.value
    const arc = stylized ? aspect * 1.23 : aspect
    const lift = miniature ? 0.033 * aspect : 0
    sunDirection(arc, hour, sun.value, bearing, lift)
    lightAt(hour, colors)
    if (range === 'aurora') {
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
