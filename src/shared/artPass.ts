import * as T from 'three/webgpu'
import {
  float,
  Fn,
  If,
  luminance,
  mix,
  pass,
  renderOutput,
  screenCoordinate,
  screenSize,
  screenUV,
  smoothstep,
  uniform,
  vec2,
  vec3,
  vec4,
} from 'three/tsl'
import { style } from './renderer.ts'

type RGB = T.Node<'vec3'>
type Scalar = T.Node<'float'>
const displayColor = (color: RGB) =>
  renderOutput(vec4(color, 1), T.ACESFilmicToneMapping, T.SRGBColorSpace, false).rgb

// Keep the silhouettes sharp. Cool indigo in the shadows separates the
// little figures and buildings from the lighter ground planes.
function gridlock(input: RGB) {
  const rgb = displayColor(input)
  const l = luminance(rgb)
  const ink = vec3(0.055, 0.1, 0.19).mul(smoothstep(0.05, 0.65, l).oneMinus())
  return rgb
    .add(rgb.sub(l).mul(0.28))
    .mul(vec3(1.01, 1.03, 1.04))
    .add(ink)
}

// Work on the actual low-resolution pixel grid. Ordered dithering is stable
// while the camera moves and leaves text and controls at native resolution.
function pixel(input: RGB) {
  const rgb = displayColor(input)
  const l = luminance(rgb)
  const ramp = mix(vec3(0.082, 0.037, 0.26), vec3(1.02, 0.97, 0.89), l)
  const ink = mix(rgb, ramp, 0.31).add(rgb.sub(l).mul(0.54))
  const grid = screenCoordinate.floor().mod(2)
  const threshold = grid.x.add(grid.y).mod(2).mul(2).add(grid.y).sub(1.5).mul(0.135)
  const steps = vec3(12, 13, 14)
  return ink.mul(steps).add(threshold).add(0.5).floor().div(steps)
}

// Choose the least varied local patch around each pixel. This merges
// texture detail into painted shapes without blurring both sides of an edge.
function painterly(map: T.TextureNode) {
  const step = screenSize.y.min(screenSize.x).mul(0.0019).clamp(1, 2.5).div(screenSize)
  const center = map.rgb
  const l = luminance(center)
  const patch = (i: number, j: number) => {
    const a = map.sample(screenUV.add(step.mul(vec2(i, 0)))).rgb
    const b = map.sample(screenUV.add(step.mul(vec2(0, j)))).rgb
    const c = map.sample(screenUV.add(step.mul(vec2(i, j)))).rgb
    const error = luminance(a)
      .sub(l)
      .abs()
      .add(luminance(b).sub(l).abs())
      .add(luminance(c).sub(l).abs())
    const weight = error.add(l.mul(0.18)).add(0.005).pow(-2)
    return { color: a.add(b).add(c).mul(weight), weight }
  }
  const patches = [patch(1, 1), patch(-1, 1), patch(-1, -1), patch(1, -1)]
  const total = patches.map((p) => p.weight).reduce((a, b) => a.add(b))
  const wash = patches
    .map((p) => p.color)
    .reduce((a, b) => a.add(b))
    .div(total.mul(3))
  const rgb = displayColor(mix(center, wash, 0.4))
  const value = luminance(rgb)
  const bands = value.mul(11)
  const stepped = bands
    .floor()
    .add(smoothstep(0.27, 0.73, bands.fract()))
    .div(11)
  const cool = vec3(0.019, 0.116, 0.144)
  const sun = vec3(1.04, 0.93, 0.735)
  const ramp = mix(cool, sun, smoothstep(0.04, 0.96, value))
  return mix(rgb, ramp, 0.31)
    .add(rgb.sub(value).mul(0.48))
    .add(stepped.sub(value).mul(0.94))
    .sub(0.43)
    .mul(1.11)
    .add(0.43)
}

// Keep snow, fabric and the athlete in focus. A restrained, depth-only
// falloff separates distant scenery without washing out the entire frame.
function miniature(map: T.TextureNode, viewZ: Scalar, focus: Scalar, snow: boolean) {
  const relative = viewZ.negate().div(focus.max(1))
  const far = smoothstep(snow ? 1.18 : 3.8, snow ? 4.2 : 14, relative)
  const near = smoothstep(0.24, 0.49, relative).oneMinus()
  const defocus = far.max(near)
  const blur = snow
    ? far.mul(screenSize.y.mul(0.000245).clamp(0.18, 0.549)).max(near.mul(0.53))
    : defocus.mul(0.53)
  const step = blur.add(1).div(screenSize)
  const dx = vec2(step.x, 0),
    dy = vec2(0, step.y)
  const centre = map.rgb
  const a = map.sample(screenUV.sub(dx)).rgb
  const b = map.sample(screenUV.add(dx)).rgb
  const c = map.sample(screenUV.sub(dy)).rgb
  const d = map.sample(screenUV.add(dy)).rgb
  const mean = a.add(b).add(c).add(d).mul(0.25)
  // Limit local contrast in HDR. Snow glints and cabin lights should
  // never introduce a dark outline into their neighbours.
  const energy = luminance(centre)
  const detail = energy.sub(luminance(mean)).div(energy.add(0.06)).clamp(-0.18, 0.22)
  const crisp = centre.mul(detail.mul(0.81).add(1))
  // Blend along high-contrast diagonals. Reuse the same four taps so
  // a subpixel edge on a ski pole doesn't need a multisample target.
  const edgeX = luminance(a).sub(luminance(b)).abs()
  const edgeY = luminance(c).sub(luminance(d)).abs()
  const diagonal = edgeX.min(edgeY).div(edgeX.max(edgeY).add(0.05))
  const edge = smoothstep(0.25, 0.79, diagonal).mul(0.41)
  const resolved = mix(crisp, mix(centre, mean, 0.68), defocus.max(edge))
  // Sample a wider circle of confusion only on the near snow and distant
  // ridges. Keep the skier and the current gate in focus.
  const lens = Fn(() => {
    const color = resolved.toVar()
    const defocusRadius = smoothstep(0.305, 0.72, relative)
      .oneMinus()
      .max(smoothstep(7.21, 10.73, relative).mul(0.398))
    If(defocusRadius.greaterThan(0.015), () => {
      const extent = defocusRadius.mul(screenSize.y.mul(0.00468).clamp(3, 11)).add(0.8)
      const scale = extent.div(screenSize)
      const sum = centre.toVar()
      const weights = float(1).toVar()
      const count = 12
      for (let i = 0; i < count; i++) {
        const radius = Math.sqrt((i + 0.5) / count)
        const angle = i * 2.39996323
        const point = vec2(Math.cos(angle) * radius, Math.sin(angle) * radius)
        // Integrate the brighter tips over the aperture before tone mapping.
        const tap = map.sample(screenUV.add(point.mul(scale))).level(float(0)).rgb
        const weight = smoothstep(0.34, 0.95, luminance(tap)).mul(0.308).add(1)
        sum.addAssign(tap.mul(weight))
        weights.addAssign(weight)
      }
      color.assign(mix(resolved, sum.div(weights), defocusRadius.mul(3.2).clamp()))
    })
    return color
  })
  const rgb = displayColor(snow ? lens() : resolved)
  const vignette = smoothstep(0.28, 0.72, screenUV.sub(0.5).length())
  return rgb
    .add(rgb.sub(luminance(rgb)).mul(snow ? 0.047 : 0.23))
    .mul(vec3(1.04, 1.011, 0.964))
    .mul(float(1).sub(vignette.mul(snow ? 0.099 : 0.16)))
    .sub(0.36)
    .mul(snow ? 1.04 : 1.055)
    .add(0.36)
}

// Replace the standard display transform, rather than stacking effects or
// keeping multiple renderers alive. Only the selected shader is constructed.
export function artPass(
  renderer: T.WebGPURenderer,
  scene: T.Scene,
  camera: T.PerspectiveCamera,
  snow = false,
) {
  if (style === 'original') return
  const beauty = pass(scene, camera)
  const image = beauty.getTextureNode('output')
  const focus = uniform(7)
  const color =
    style === 'pixel'
      ? pixel(image.rgb)
      : style === 'painterly'
        ? painterly(image)
        : style === 'gridlock'
          ? gridlock(image.rgb)
          : miniature(image, beauty.getViewZNode(), focus, snow)
  const pipeline = new T.RenderPipeline(renderer, vec4(color.clamp(), 1))
  pipeline.outputColorTransform = false
  return {
    render(distance: number) {
      focus.value = distance
      pipeline.render()
    },
  }
}
