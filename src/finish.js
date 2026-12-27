import { height, powderDepth, clamp, blanket, penetration } from './pass.js'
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
export function finish(car, environment, powder, atlas) {
  const offset = uniform(0)
  // Local rail heights at both axles, left then right. Deform the springs
  // toward the attachment on the runner and leave the top mounts fixed.
  const travel = uniform(new T.Vector4())
  const probe = new T.Vector3()
  const adjust = (x, z, s) => {
    probe.set(x, 0, z).applyQuaternion(car.quaternion).add(car.position)
    if (!s.ground) return -0.066
    const depth = powderDepth(probe.x, -probe.z)
    const blade = s.runners[x < 0 ? 0 : 1]
    const bed = height(probe.x, -probe.z) + blanket(depth) - penetration(depth, blade.load, blade.churn)
    return clamp(bed - probe.y - 0.006, -0.16, 0.16)
  }
  const p = positionGeometry
  const coord = vec2(p.x.add(p.y.mul(0.38)), p.z.add(p.y.mul(0.73)))
  const grain = texture(powder, coord.mul(0.98)).g
  const patch = texture(powder, coord.mul(0.43)).g
  const crystals = grain.mul(0.68).add(patch.mul(0.32))
  const shelf = smoothstep(0.25, 0.84, normalGeometry.y)
  const grime = smoothstep(0.14, 0.88, p.y).oneMinus()
  // A branch leaves a patch on the side it touched. Loose powder
  // blows off the exposed surfaces as the sled picks up speed.
  const coat = uniform(new T.Vector2())
  const load = mix(coat.x, coat.y, smoothstep(-0.65, 0.65, p.x))
  const loose = smoothstep(0.805, 0.932, crystals).mul(load).mul(shelf).mul(1.32)
  const buildup = smoothstep(0.89, 0.968, crystals)
    .mul(grime.mul(0.68).add(shelf.mul(0.48)).add(0.03))
    .add(loose)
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
    if (!glass) {
      const axle = mix(travel.xy, travel.zw, smoothstep(-0.1, 0.1, p.x))
      const dz = mix(axle.x, axle.y, p.z.add(1).mul(0.5))
      const outboard = smoothstep(0.685, 0.782, p.x.abs())
      const weight = outboard.mul(smoothstep(0.19, 0.666, p.y).oneMinus())
      material.positionNode = p.add(vec3(0, dz.mul(weight), 0))
    }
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
    coat.value.set(s.coating[0], s.coating[1])
    offset.value = s.d * 0.012
    travel.value.set(adjust(-0.94, -1, s), adjust(-0.94, 1, s), adjust(0.94, -1, s), adjust(0.94, 1, s))
    brake.setRGB(braking ? 14 : 5.7, braking ? 0.57 : 0.103, 0.023)
  }
}
