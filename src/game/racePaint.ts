import * as T from 'three/webgpu'
import { attribute, mix, smoothstep, uniform, uv, vec3 } from 'three/tsl'

// Reuse the loaded Blender geometry, including glass and lens masks. Only
// the team pigment changes between competitors.
export function racePaint(index: number, boat: boolean) {
  const paint = new T.MeshStandardNodeMaterial({ side: T.DoubleSide })
  const base = attribute('color', 'vec3')
  const team = uniform(new T.Color([0x02baff, 0xd3fa21, 0xff2161][index]))
  const kind = uv().x
  const lamp = kind.sub(5).abs().mul(100).clamp().oneMinus()
  const glass = kind.sub(4).abs().mul(100).clamp().oneMinus()
  const peak = base.r.max(base.g).max(base.b)
  const colored = boat
    ? smoothstep(0.08, 0.19, peak.sub(base.r.min(base.g).min(base.b))).mul(lamp.max(glass).oneMinus())
    : kind.sub(6).abs().mul(100).clamp().oneMinus()
  const pigment = mix(base, team.mul(peak.mul(0.35).add(0.71)), colored)
  paint.colorNode = mix(pigment, vec3(0.035, 0.078, 0.122), glass)
  paint.emissiveNode = base.mul(lamp.mul(1.65)).add(team.mul(colored.mul(0.1)))
  paint.metalnessNode = glass.mul(0.28).add(0.18)
  paint.roughnessNode = glass.mul(-0.22).add(0.38)
  return paint
}
