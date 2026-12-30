import { staticTexture } from '../rendering/staticTexture.ts'
import * as T from 'three/webgpu'
import { renderGroup, uniform } from 'three/tsl'
import { mix as lerp, random, smooth as smoothUnit } from '../../shared/math.ts'
import { startHours } from './day.ts'

// Linear HDR colours. Keep the snow in skylight cool as direct light
// turns from pale apricot at first light to copper in the evening.
const lighting = {
  dawn: {
    direct: [5.63, 3.24, 2.65],
    diffuse: [0.39, 0.59, 1.13],
    zenith: [0.028, 0.071, 0.209],
    horizon: [0.94, 0.42, 0.347],
    solar: [1, 0.477, 0.303],
    shadow: [0.108, 0.088, 0.177],
    ridge: [0.692, 0.72, 0.996],
    fog: [0.217, 0.215, 0.387],
  },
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
  midnight: {
    direct: [0.46, 0.67, 1.12],
    diffuse: [0.074, 0.125, 0.302],
    zenith: [0.0008, 0.0018, 0.009],
    horizon: [0.021, 0.042, 0.119],
    solar: [0.044, 0.081, 0.16],
    shadow: [0.009, 0.015, 0.043],
    ridge: [0.064, 0.122, 0.282],
    fog: [0.016, 0.037, 0.103],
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
  sunset: {
    direct: [7.92, 3.97, 1.94],
    diffuse: [0.65, 0.72, 1.25],
    zenith: [0.04, 0.035, 0.164],
    horizon: [1.16, 0.346, 0.154],
    solar: [1, 0.385, 0.143],
    shadow: [0.134, 0.079, 0.158],
    ridge: [1.07, 0.795, 0.876],
    fog: [0.248, 0.177, 0.351],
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
type SkyColors = Record<keyof typeof lighting.afternoon, T.UniformNode<'vec3', T.Vector3>>
const stops: [number, keyof typeof lighting][] = [
  [0, 'midnight'],
  [2.5, 'night'],
  [4.35, 'blue'],
  [startHours.dawn, 'dawn'],
  [startHours.golden, 'golden'],
  [startHours.day, 'day'],
  [14.5, 'afternoon'],
  [startHours.sunset, 'sunset'],
  [startHours.alpine, 'alpine'],
  [19.65, 'blue'],
  [21.5, 'night'],
  [24, 'midnight'],
]
const channels = Object.keys(lighting.day) as (keyof SkyColors)[]
export function lightAt(hour: number, colors: SkyColors) {
  let i = 1
  while (i < stops.length - 1 && hour > stops[i][0]) i++
  const [a, from] = stops[i - 1],
    [b, to] = stops[i]
  const amount = smoothUnit((hour - a) / (b - a))
  for (const key of channels) {
    const first = lighting[from][key],
      last = lighting[to][key]
    colors[key].value.set(
      lerp(first[0], last[0], amount),
      lerp(first[1], last[1], amount),
      lerp(first[2], last[2], amount),
    )
  }
}

export function skyColors() {
  const colors = {} as SkyColors
  for (const [key, value] of Object.entries(lighting.golden))
    colors[key as keyof SkyColors] = uniform(new T.Vector3(...value)).setGroup(renderGroup)
  return colors
}

export const starField = staticTexture(() => {
  // Sparse, sky-anchored stars. Place them behind both cloud layers.
  const rng = random(86751)
  const stars = new Uint8Array(512 ** 2)
  for (let i = 0; i < 940; i++)
    stars[Math.floor(rng() * stars.length)] = 24 + Math.floor(231 * rng() ** 4)
  const starMap = new T.DataTexture(stars, 512, 512, T.RedFormat)
  starMap.wrapS = starMap.wrapT = T.RepeatWrapping
  starMap.minFilter = starMap.magFilter = T.LinearFilter
  starMap.needsUpdate = true
  return starMap
})
