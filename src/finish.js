import * as T from 'three/webgpu'
import {
  texture,
  positionGeometry,
  normalGeometry,
  smoothstep,
  mix,
  vec3,
  vec2,
  float,
  normalize,
  normalWorld,
  cameraPosition,
  positionWorld,
  reflect,
  atan,
  uniform,
} from 'three/tsl'

// Sample in object coordinates. Ice remains on each panel as the body rolls.
export function finish(car, peaks, powder, atlas) {
  const environment = peaks.clone()
  environment.mapping = T.EquirectangularReflectionMapping
  environment.wrapS = T.RepeatWrapping
  environment.needsUpdate = true
  const offset = uniform(0)
  const p = positionGeometry
  const coord = vec2(p.x.add(p.y.mul(0.38)), p.z.add(p.y.mul(0.73)))
  const grain = texture(powder, coord.mul(0.98)).g
  const patch = texture(powder, coord.mul(0.43)).g
  const crystals = grain.mul(0.68).add(patch.mul(0.32))
  const shelf = smoothstep(0.25, 0.84, normalGeometry.y)
  const grime = smoothstep(0.14, 0.88, p.y).oneMinus()
  const buildup = smoothstep(0.89, 0.968, crystals)
    .mul(grime.mul(0.68).add(shelf.mul(0.48)).add(0.03))
    .clamp()
  const frost = vec3(0.61, 0.72, 0.84)
  let brake
  car.traverse((m) => {
    if (!m.isMesh) return
    m.castShadow = m.receiveShadow = true
    const base = m.material
    const id = base.name
    if (id === 'Tail') {
      brake = base.emissive
      return
    }
    const paint = id === 'Tangerine' || id === 'Porcelain'
    const glass = id === 'Canopy'
    const material = new T.MeshPhysicalNodeMaterial({
      envMap: environment,
      envMapIntensity: glass ? 1.5 : 1.26,
      clearcoat: paint ? 0.97 : glass ? 1 : 0,
      clearcoatRoughness: glass ? 0.06 : 0.19,
    })
    const color = id === 'Tangerine' ? new T.Color(0xec4409) : base.color
    const surface = vec3(color.r, color.g, color.b)
    material.colorNode = mix(surface.mul(grain.sub(0.82).mul(0.53).add(1)), frost, buildup)
    material.roughnessNode = mix(
      grain
        .sub(0.8)
        .mul(0.43)
        .add(paint ? 0.235 : base.roughness),
      0.91,
      buildup,
    )
    material.metalnessNode = float(paint ? 0.44 : base.metalness).mul(buildup.oneMinus())
    if (glass) {
      // Sweeping dark treeline in the panoramic visor, above the snow reflection.
      const ray = reflect(normalize(positionWorld.sub(cameraPosition)), normalize(normalWorld))
      const x = atan(ray.x, ray.z).mul(1.2).add(offset).fract()
      const v = ray.y.mul(1.16).add(0.38)
      const spruce = texture(atlas, vec2(x, v.clamp(0, 1)))
      const silhouette = spruce.a
        .mul(smoothstep(0.82, 0.98, v).oneMinus())
        .mul(smoothstep(0.03, 0.22, v))
      material.emissiveNode = mix(
        vec3(0.002, 0.003, 0.005),
        vec3(0.011, 0.019, 0.032),
        smoothstep(-0.53, 0.13, ray.y),
      ).mul(silhouette.mul(0.91).oneMinus())
    }
    m.material = material
    base.dispose()
  })
  return (s, braking) => {
    offset.value = s.d * 0.012
    brake.setRGB(braking ? 14 : 5.7, braking ? 0.57 : 0.103, 0.023)
  }
}
