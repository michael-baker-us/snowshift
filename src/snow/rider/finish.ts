import type { ArtStyle } from '../../shared/art.ts'
import { pigment } from '../scenery/pigment.ts'
import { teamColor } from './paint.ts'
import type { Sled } from '../physics/sled.ts'
import type { Air } from '../atmosphere/weather.ts'
import { floodLight } from '../scenery/stands.ts'
import { reflection } from '../scenery/materials.ts'
import * as T from 'three/webgpu'
import {
  texture,
  positionGeometry,
  normalGeometry,
  normalFlat,
  smoothstep,
  mix,
  vec3,
  vec2,
  float,
  uniform,
} from 'three/tsl'

// Sample in object coordinates. Ice remains on each panel as the body rolls.
export function finish(
  machine: T.Object3D,
  environment: T.Texture,
  powder: T.Texture,
  atlas: T.Texture,
  detail: T.Texture,
  peaks: T.Texture,
  air?: Air,
  style: ArtStyle = 'original',
) {
  const offset = uniform(0)
  const travel = uniform(new T.Vector2())
  const cache = new Map<string, T.MeshPhysicalNodeMaterial>()
  const p = positionGeometry
  const coord = vec2(p.x.add(p.y.mul(0.38)), p.z.add(p.y.mul(0.73)))
  const grain = texture(powder, coord.mul(0.98)).g
  // Fine tooling marks run along the rails. The painted fairing has a
  // softer, mottled clearcoat, masked away where the snow has settled.
  const finishNoise = texture(detail, coord.mul(1.9))
  const scratches = texture(detail, vec2(p.x.mul(5.2).add(p.y.mul(3.1)), p.z.mul(0.32)))
  const patch = texture(powder, coord.mul(0.43)).g
  const crystals = grain.mul(0.68).add(patch.mul(0.32))
  const shelf = smoothstep(0.25, 0.84, normalGeometry.y)
  const grime = smoothstep(0.14, 0.88, p.y).oneMinus()
  // A branch leaves a patch on the side it touched. Loose powder
  // blows off the exposed surfaces as the snowmobile picks up speed.
  const coat = uniform(new T.Vector2())
  const load = mix(coat.x, coat.y, smoothstep(-0.65, 0.65, p.x))
  const loose = smoothstep(0.805, 0.932, crystals).mul(load).mul(shelf).mul(1.32)
  const buildup = smoothstep(0.89, 0.968, crystals)
    .mul(grime.mul(0.68).add(shelf.mul(0.48)).add(0.03))
    .add(loose)
    .clamp()
  const frost = vec3(0.61, 0.72, 0.84)
  let brake: T.Color
  machine.traverse((m) => {
    if (!(m instanceof T.Mesh)) return
    m.castShadow = m.receiveShadow = true
    const base = m.material as T.MeshStandardMaterial
    const id = base.name
    if (id === 'Projector') {
      m.material = base.clone()
      m.material.emissive.setRGB(2.3, 3.2, 4.1)
      return
    }
    if (id === 'Tail') {
      m.material = base.clone()
      brake = m.material.emissive
      return
    }
    const suspended = m.parent === machine && !(m instanceof T.InstancedMesh)
    const key = id + Number(suspended)
    if (cache.has(key)) {
      m.material = cache.get(key)
      return
    }
    const paint = id === 'Tangerine' || id === 'Porcelain'
    const glass = id === 'Canopy'
    const material = new T.MeshPhysicalNodeMaterial({
      envMap: environment,
      envMapIntensity: glass ? 0.94 : 1.16,
      clearcoat: paint ? 0.97 : glass ? 1 : 0,
      clearcoatRoughness: glass ? 0.06 : 0.19,
    })
    if (suspended && !glass) {
      const dz = mix(travel.x, travel.y, smoothstep(-0.1, 0.1, p.x))
      const weight = smoothstep(0.42, 0.563, p.x.abs()).mul(smoothstep(0.21, 0.54, p.y).oneMinus())
      material.positionNode = p.add(vec3(0, dz.mul(weight), 0))
    }
    const color = id === 'Tangerine' ? new T.Color(0xec4409) : base.color
    // A different paint or alloy should not compile another physical shader.
    const original = uniform(new T.Vector3(color.r, color.g, color.b))
    const surface = id === 'Tangerine' ? teamColor(original) : original
    material.colorNode = mix(surface.mul(grain.sub(0.82).mul(0.53).add(1)), frost, buildup)
    const wear =
      id === 'Steel' || id === 'Graphite'
        ? scratches.r.sub(0.5).mul(0.26)
        : finishNoise.r.sub(0.5).mul(0.097)
    if (paint || glass) material.clearcoatNode = buildup.oneMinus().mul(0.98)
    material.roughnessNode = mix(
      grain
        .sub(0.8)
        .mul(0.43)
        .add(uniform(paint ? 0.274 : base.roughness))
        .add(wear)
        .clamp(0.08, 0.94),
      0.91,
      buildup,
    )
    material.metalnessNode = uniform(paint ? 0.23 : base.metalness).mul(buildup.oneMinus())
    material.emissiveNode = material.colorNode.mul(floodLight(air))
    if (style === 'poly') {
      material.normalNode = normalFlat
      material.colorNode = mix(surface, frost, smoothstep(0.25, 0.42, buildup))
      material.roughnessNode = uniform(paint ? 0.31 : base.roughness)
      material.emissiveNode = material.colorNode.mul(floodLight(air).add(paint ? 0.16 : 0.035))
    } else if (style !== 'original') {
      // Retain the live powder load and suspension on every finish.
      const felt = style === 'miniature'
      const deposit = felt ? buildup : smoothstep(0.24, 0.48, buildup)
      const coat = pigment(style, detail, surface)
      material.colorNode = mix(coat, frost, deposit)
      if (style === 'pixel') material.normalNode = normalFlat
      if (!glass) {
        material.envMapIntensity = felt ? 0.46 : 0.12
        material.clearcoatNode = float(felt && paint ? 0.53 : 0)
        material.roughnessNode = float(felt && paint ? 0.36 : 0.76)
        material.metalnessNode = uniform(base.metalness * 0.24)
      }
      material.emissiveNode = material.colorNode.mul(floodLight(air).add(paint ? 0.14 : 0.046))
    }
    if (glass) {
      material.emissiveNode = reflection(peaks, atlas, offset, air)
        .mul(vec3(0.106, 0.158, 0.195))
        .mul(buildup.oneMinus())
    }
    m.material = material
    cache.set(key, material)
  })
  return (s: Sled, braking: number, skis: T.Object3D[]) => {
    coat.value.set(s.coating[0], s.coating[1])
    offset.value = s.d * 0.012
    travel.value.set(skis[0].position.y, skis[1].position.y)
    brake.setRGB(5.7 + 8.3 * braking, 0.103 + 0.467 * braking, 0.023)
  }
}
