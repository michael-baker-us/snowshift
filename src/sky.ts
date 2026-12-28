import type { Sky } from './render.ts'
import type { Air } from './weather.ts'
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
import { lightningAtlas } from './lightning.ts'
import { startHours } from './day.ts'
import { clamp, mix as lerp, random } from './pass.ts'

// Distances are in cloud-space metres. The two layers follow the average
// grade of this endless run, at different scales for natural parallax.
const base = 136,
  thickness = 36,
  slope = 0.315,
  period = 624
const lowScale = 3.8,
  highScale = 6
const size = 72,
  highSize = 768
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
// Clearer weather under the high midday sun.
const clearing = (sun: T.Vector3) => smooth(0.048, 0.094, sun.y) * 0.13
const lighting = {
  afternoon: {
    direct: [4.85, 4.19, 3.31],
    diffuse: [0.67, 0.93, 1.45],
    zenith: [0.015, 0.079, 0.203],
    horizon: [0.59, 0.63, 0.7],
    solar: [1, 0.83, 0.64],
    shadow: [0.133, 0.186, 0.28],
    ridge: [0.89, 1.01, 1.13],
    fog: [0.19, 0.31, 0.47],
  },
  blue: {
    direct: [0.36, 0.26, 0.49],
    diffuse: [0.28, 0.34, 0.71],
    zenith: [0.009, 0.013, 0.057],
    horizon: [0.5, 0.11, 0.15],
    solar: [0.36, 0.091, 0.065],
    shadow: [0.032, 0.027, 0.078],
    ridge: [0.45, 0.32, 0.56],
    fog: [0.104, 0.089, 0.23],
  },
  night: {
    direct: [0.41, 0.56, 0.89],
    diffuse: [0.097, 0.16, 0.34],
    zenith: [0.0014, 0.003, 0.014],
    horizon: [0.031, 0.058, 0.135],
    solar: [0.028, 0.056, 0.109],
    shadow: [0.012, 0.019, 0.043],
    ridge: [0.084, 0.14, 0.29],
    fog: [0.026, 0.05, 0.117],
  },

  golden: {
    direct: [7.9, 5.04, 2.68],
    diffuse: [0.56, 0.84, 1.39],
    zenith: [0.011, 0.064, 0.172],
    horizon: [0.82, 0.52, 0.29],
    solar: [1, 0.55, 0.19],
    shadow: [0.078, 0.104, 0.16],
    ridge: [1.04, 0.98, 0.96],
    fog: [0.166, 0.24, 0.33],
  },
  day: {
    direct: [5.62, 5.31, 5.04],
    diffuse: [0.68, 0.95, 1.49],
    zenith: [0.01, 0.081, 0.24],
    horizon: [0.35, 0.58, 0.89],
    solar: [1, 0.95, 0.87],
    shadow: [0.18, 0.253, 0.36],
    ridge: [0.79, 1.04, 1.34],
    fog: [0.21, 0.347, 0.54],
  },
  alpine: {
    direct: [7.8, 2.72, 1.24],
    diffuse: [0.43, 0.54, 1.02],
    zenith: [0.034, 0.039, 0.132],
    horizon: [1.08, 0.28, 0.124],
    solar: [1, 0.26, 0.081],
    shadow: [0.083, 0.058, 0.129],
    ridge: [0.86, 0.6, 0.8],
    fog: [0.193, 0.161, 0.317],
  },
}
const smooth = (a: number, b: number, x: number) => {
  const t = clamp((x - a) / (b - a), 0, 1)
  return t * t * (3 - 2 * t)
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

export function cloudSample(bytes: Uint8Array<ArrayBuffer>, x: number, y: number, z: number, n = size) {
  const u = (x - Math.floor(x)) * n + n - 0.5
  const v = (y - Math.floor(y)) * n + n - 0.5
  const i = Math.floor(u) % n,
    j = (i + 1) % n
  const a = Math.floor(v) % n,
    b = (a + 1) % n
  const w = (z - Math.floor(z)) * n + n - 0.5
  const k = bytes.length === n * n ? 0 : Math.floor(w) % n
  const bottom = bilinear(bytes, k * n * n, i, j, a * n, b * n, u - Math.floor(u), v - Math.floor(v))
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
export function sunDirection(narrow: number, hour = startHours.golden, result = new T.Vector3()) {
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
  const azimuth = reach * lerp(Math.sin(phase), Math.sin((moonTime * Math.PI) / 8), night)
  const elevation = lerp(solarHeight, moonHeight, night)
  return result.set(Math.sin(azimuth), elevation, -Math.cos(azimuth)).normalize()
}

type SkyColors = Record<keyof typeof lighting.afternoon, T.UniformNode<'vec3', T.Vector3>>
const stops: [number, keyof typeof lighting][] = [
  [0, 'day'],
  [2.5, 'afternoon'],
  [5.6, 'golden'],
  [6.8, 'alpine'],
  [7.65, 'blue'],
  [9.5, 'night'],
]
function lightAt(hour: number, colors: SkyColors) {
  const distance = Math.abs(hour - 12)
  let i = 1
  while (i < stops.length - 1 && distance > stops[i][0]) i++
  const [a, from] = stops[i - 1],
    [b, to] = stops[i]
  const amount = smooth(a, b, distance)
  for (const key of Object.keys(colors) as (keyof SkyColors)[]) {
    const first = lighting[from][key],
      last = lighting[to][key]
    colors[key].value.set(
      lerp(first[0], last[0], amount),
      lerp(first[1], last[1], amount),
      lerp(first[2], last[2], amount),
    )
  }
}

// Integrate the column through a point on the mid-plane. The column is
// periodic, including the erosion octave, so one small tile covers the pass.
function transmission(bytes: Uint8Array<ArrayBuffer>, sun: T.Vector3, u: number, v: number) {
  const depth = sun.y - slope * sun.z
  let mass = 0
  const n = 12
  for (let i = 0; i < n; i++) {
    const h = (i + 0.5) / n
    const offset = ((h - 0.5) * thickness) / (depth * period)
    const x = u + sun.x * offset,
      z = v + sun.z * offset,
      w = h * 0.148 + 0.29
    const field = cloudSample(bytes, x, z, w)
    const fine = cloudSample(bytes, x * 4 + 0.07, z * 4, w * 4)
    mass += smooth(0.49, 0.82, field - clearing(sun) + 0.18 * (fine - 0.5) - (h - 0.5) ** 2 * 0.98)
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
    filling: { index: number; tile: Uint8Array<ArrayBuffer>; sun: T.Vector3; row: number } | null = null
  function get(slot: number, rows = shadowSize) {
    const index = slot % 48
    if (maps.has(index)) return maps.get(index)!
    if (filling?.index !== index) {
      filling = {
        index,
        tile: new Uint8Array(shadowSize ** 2),
        sun: sunDirection(aspect, index / 2),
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
  return (hour: number, narrow: number) => {
    if (aspect !== narrow) {
      aspect = narrow
      maps.clear()
      filling = null
    }
    const slot = Math.floor(hour * 2)
    const a = get(slot),
      b = get(slot + 1)
    get(slot + 2, 4)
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
) {
  const depth = sun.y - slope * sun.z
  const height = camera.y - slope * camera.z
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

// Trace of the distant peaks in sky.jpg (1150 x 383 reference). The
// transition is feathered into horizon haze rather than cutting the peaks.
function skyline() {
  // prettier-ignore
  const ridge = [[0,226],[38,228],[54,218],[94,235],[150,248],[204,225],[236,215],[293,234],[332,233],
    [409,223],[451,205],[496,216],[525,208],[559,199],[581,205],[602,196],[623,193],[662,180],[690,195],
    [725,183],[744,177],[794,161],[810,146],[835,143],[855,132],[881,152],[901,149],[955,129],[1000,114],
    [1016,121],[1039,113],[1071,145],[1109,153],[1133,147],[1150,162]]
  let j = 1
  const pixels = Uint8Array.from({ length: 1150 }, (_, x) => {
    if (x > ridge[j][0]) j++
    const [a, b] = ridge[j - 1],
      [c, d] = ridge[j]
    return Math.round(255 * (1 - lerp(b, d, (x - a) / (c - a)) / 383))
  })
  const mask = new T.DataTexture(pixels, pixels.length, 1, T.RedFormat)
  mask.wrapS = T.MirroredRepeatWrapping
  mask.minFilter = mask.magFilter = T.LinearFilter
  mask.needsUpdate = true
  return mask
}

export function atmosphere(
  map: T.Texture,
  air: Air,
  bytes: Uint8Array<ArrayBuffer>,
  highBytes: Uint8Array<ArrayBuffer>,
  detail: T.Texture,
  { gpu, mobile }: { gpu: boolean; mobile: boolean },
) {
  if (highBytes.length !== highSize ** 2) throw new Error('Invalid upper cloud field')
  const ridge = skyline()
  const lightning = lightningAtlas()
  // Sparse, sky-anchored stars. Place them behind both cloud layers.
  const rng = random(86751)
  const stars = new Uint8Array(512 ** 2)
  for (let i = 0; i < 940; i++)
    stars[Math.floor(rng() * stars.length)] = 24 + Math.floor(231 * rng() ** 4)
  const starMap = new T.DataTexture(stars, 512, 512, T.RedFormat)
  starMap.wrapS = starMap.wrapT = T.RepeatWrapping
  starMap.minFilter = starMap.magFilter = T.LinearFilter
  starMap.needsUpdate = true
  const high = new T.DataTexture(highBytes, highSize, highSize, T.RedFormat)
  high.wrapS = high.wrapT = T.RepeatWrapping
  high.magFilter = T.LinearFilter
  high.minFilter = T.LinearMipmapLinearFilter
  high.generateMipmaps = true
  high.needsUpdate = true
  if (bytes.length !== size ** 3) throw new Error('Invalid cloud volume')
  const field = new T.Data3DTexture(bytes, size, size, size)
  field.format = T.RedFormat
  field.wrapS = field.wrapT = field.wrapR = T.RepeatWrapping
  field.magFilter = field.minFilter = T.LinearFilter
  field.needsUpdate = true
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
  const drift = air.wind.mul(lowSpeed)
  const lowTravel = vec2(drift, drift.mul(0.23))
  const highTravel = vec2(air.wind.mul(highSpeed), air.wind.mul(-highSpeed * 0.15))
  const altitude = (p: T.Node<'vec3'>) => p.y.sub(p.z.mul(slope))
  const intersect = (p: T.Node<'vec3'>, direction: T.Node<'vec3'>, distance: number, scale: number) => {
    const t = float(distance).sub(altitude(p).div(scale)).div(altitude(direction).max(0.14))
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
  const bias = uniform(0)
  const upperCover = (sheet: T.Node<'float'>) => smoothstep(0.38, 0.74, sheet.sub(bias))
  const upperShadow = upperCover(texture(high, highPoint(positionWorld, sun)).r)
  const columns = texture(shadow, mid)
  const darkness = uniform(0)
  const diskVisibility = uniform(1)
  const directSky = air.cover.oneMinus().pow(2)
  const cloudLightAtGround = mix(columns.r, columns.g, weight).mul(upperShadow.mul(-0.77).add(1))
  air.sun = mix(cloudLightAtGround, 1, air.clear).mul(directSky).mul(diskVisibility)
  const starShift = uniform(0)
  air.night = darkness
  air.powderTint = mix(vec3(1), vec3(0.085, 0.139, 0.252), darkness)
  const colors = {} as SkyColors
  for (const [key, value] of Object.entries(lighting.golden))
    colors[key as keyof SkyColors] = uniform(new T.Vector3(...value))
  const { horizon, zenith } = colors
  const solar = colors.solar.mul(diskVisibility).mul(directSky)
  air.light = mix(colors.diffuse.mul(0.68), colors.direct, air.sun).mul(diskVisibility)
  air.direction = sun
  air.solar = solar
  const arcLight = vec3(0.67, 0.781, 1).mul(air.flash)
  const diffuseMist = colors.diffuse.mul(vec3(0.62, 0.52, 0.43)).mul(air.storm.mul(-0.73).add(1))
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
    const clouds = colors.shadow.mul(1.75).add(solar.mul(sun.y.max(0).add(0.15)))
    const glare = ray.dot(sun).max(0).pow(96).mul(air.warmth).mul(2.9)
    const sky = mix(clear, clouds, layer).add(solar.mul(glare)).add(arcLight)
    return mix(peaks.mul(colors.ridge), sky, smoothstep(-0.09, 0.07, ray.y))
  }
  air.lampStrength = smoothstep(0.015, 0.095, sun.y).mul(-0.84).add(1).max(darkness).max(air.cover)
  const steps = gpu ? (mobile ? 9 : 15) : 5
  material.colorNode = Fn(() => {
    const dir = normalize(positionLocal).toVar()
    const y = asin(dir.y).mul(1.42).add(0.61)
    const x = atan(dir.x, dir.z.negate())
      .mul(0.47)
      .add(0.415)
      .sub(narrow.mul(0.094))
      .add(cameraPosition.x.mul(0.00024))
    const radius = dir.sub(sun).length().toVar()
    const halo = smoothstep(0.01, 0.26, radius).oneMinus()
    const disk = smoothstep(0.008, 0.0105, radius).oneMinus()
    const deck = altitude(dir).max(0.14)
    const height = altitude(cameraPosition).div(lowScale)
    const origin = cameraPosition.xz.div(lowScale).sub(lowTravel)
    const edge = y.sub(texture(ridge, vec2(x, 0.5)).r)
    const above = smoothstep(0.002, 0.081, edge)
    const cover = smoothstep(-0.074, 0.07, edge).mul(air.clear.oneMinus())
    const rock = texture(map, vec2(x, y)).rgb
    // Preserve the photographic fine relief while tinting sunlit summits
    // separately from the shaded valley and the distant haze.
    const highlights = smoothstep(0.18, 0.7, rock.r).mul(smoothstep(0.18, 0.46, y))
    const mountains = rock
      .mul(colors.ridge)
      .mul(air.warmth.mul(0.41).add(0.65))
      .add(solar.mul(highlights).mul(0.25).mul(air.warmth))

    // Cirrus has a finer, sheared edge and a lit and shaded side.
    const highUV = highPoint(cameraPosition, dir)
    const coarseSheet = texture(high, highUV).r
    const wisps = texture(high, highUV.mul(4.8).add(vec2(air.wind.mul(0.00049), 0))).r.sub(0.5)
    const cloud = coarseSheet.add(wisps.mul(0.24))
    const opacity = mix(upperCover(cloud), 1, air.cover).mul(air.clear.oneMinus())
    const silver = smoothstep(0.32, 0.51, cloud.sub(bias)).mul(
      smoothstep(0.51, 0.72, cloud.sub(bias)).oneMinus(),
    )
    const highShade = coarseSheet.sub(texture(high, highUV.add(sun.xz.mul(0.006))).r)
    const gradient = smoothstep(0.43, float(0.82).sub(bias), y)
    const clearBand = smoothstep(0.4, float(1.14).sub(bias), y)
    const blue = mix(horizon, zenith, mix(gradient, clearBand, air.clear))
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
    const skyUV = vec2(atan(dir.x, dir.z.negate()).sub(starShift), dir.y)
    const stars = texture(starMap, skyUV.mul(1.15))
      .r.mul(darkness)
      .mul(smoothstep(-0.07, 0.12, dir.y))
    const clear = blue.add(glow).add(vec3(0.8, 0.87, 1).mul(stars))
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
        const uv = origin.add(dir.xz.mul(t)).div(period).add(lowOffset)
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
        for (let i = 0; i < steps; i++) sampleLayer(float(i), slice(0.29 + (0.148 * (i + 0.5)) / steps))
    })
    // Cold low cloud lies in front of the lower slopes. A nearer layer
    // moves more quickly across the peaks and responds to the rider's path.
    const bank = vec3(
      cameraPosition.xz.mul(0.46).add(dir.xz.mul(265)).sub(lowTravel).div(398),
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
    const view = mix(sky.mul(through).add(scatter), mist, fog.mul(0.42).mul(air.clear.oneMinus()))
    // Wind-sheared scud below the high cloud layer. Valley fog softens
    // the skyline progressively before it reaches the overhead deck.
    const cloudBase = colors.diffuse.mul(vec3(0.27, 0.255, 0.238))
    const ceiling = cloudBase
      .mul(curls.mul(0.84).add(cloud.mul(0.81)).add(0.11))
      .mul(air.storm.mul(-0.8).add(1))
    const bankDepth = smoothstep(0.25, 0.91, y).mul(-0.52).add(1)
    const obscured = mix(view, ceiling, air.cover.mul(0.68).mul(above))
    const result = mix(obscured, air.fog, air.hazeAmount.mul(bankDepth).clamp()).toVar()
    If(air.flash.greaterThan(0.001), () => {
      const local = dir.xy.sub(vec2(air.strikeX, 0.043))
      const uv = local.div(vec2(0.29, 0.34)).add(0.5).clamp(0.005, 0.995)
      const bolt = texture(lightning, uv.add(air.variant).mul(0.5)).level(float(0)).r
      const corona = local.length().mul(-8.4).exp().mul(curls.mul(1.6).add(0.33))
      result.addAssign(arcLight.mul(corona.add(0.18).add(bolt.mul(8.5).mul(above).mul(air.flash))))
    })
    return result
  })()
  const sky = new T.Mesh(new T.SphereGeometry(340, 48, 24), material)
  // Opaque terrain and foliage can reject hidden sky fragments early.
  sky.renderOrder = 10
  let lastHour: number, aspect: number, tile: Uint8Array<ArrayBuffer>, next: Uint8Array<ArrayBuffer>
  const resize = (portrait: number) => {
    narrow.value = portrait
  }
  const setLighting = (hour = startHours.golden) => {
    if (lastHour === hour && aspect === narrow.value) return
    lastHour = hour
    aspect = narrow.value
    sunDirection(aspect, hour, sun.value)
    lightAt(hour, colors)
    darkness.value = smooth(6.95, 9.3, Math.abs(hour - 12))
    diskVisibility.value = smooth(-0.118, -0.066, sun.value.y)
    starShift.value = (hour < 12 ? hour : hour - 24) * 0.024
    bias.value = clearing(sun.value)
    const maps = lookup(hour, aspect)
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
    const direct = sunlight(
      bytes,
      highBytes,
      camera.position,
      sun.value,
      air.wind.value,
      tile,
      next,
      weight.value,
    )
    return lerp(direct, 1, air.clear.value) * (1 - air.cover.value) ** 2
  }
  return Object.assign(sky, { resize, setLighting, update, sun }) satisfies Sky
}
