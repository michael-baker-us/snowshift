import { miniatureKit } from './miniatureKit.ts'
import type { ArtStyle } from '../../shared/art.ts'
import { modelMesh } from '../rendering/models.ts'
import type { Air } from '../atmosphere/weather.ts'
import * as T from 'three/webgpu'
import { garment } from './limbs.ts'
import { riderMaterials } from './riderMaterials.ts'

export function buildRig(
  scene: T.Object3D,
  kit: T.Object3D,
  powder: T.Texture,
  environment: T.Texture,
  detail: T.Texture,
  air: Air | undefined,
  style: ArtStyle,
) {
  const root = new T.Group()
  scene.add(root)
  const miniature = style === 'miniature'
  const poly = style === 'poly'
  const { fabric, jacket, hard, equipment, mirror, enamel, uniforms } = riderMaterials(
    powder,
    environment,
    detail,
    air,
    style,
  )
  const geometry = (name: string) => {
    const source = modelMesh(kit, name).geometry
    return miniature ? miniatureKit(name, source) : source
  }
  function part(name: string, material = hard) {
    const mesh = new T.Mesh(geometry(name), material)
    mesh.name = name
    mesh.castShadow = mesh.receiveShadow = true
    root.add(mesh)
    return mesh
  }
  const pack = part('Pack', fabric)
  if (miniature) pack.scale.set(0.942, 1.015, 0.922)
  else if (style !== 'original') pack.scale.set(0.96, 0.79, 0.85)
  const packFit = pack.scale.clone()
  const helmet = part('Helmet', enamel)
  if (style !== 'original' && !miniature) helmet.scale.setScalar(1.08)
  const lens = part('Lens', mirror)
  lens.scale.copy(helmet.scale)
  const guardShell = part('MotorGuard', hard)
  guardShell.scale.copy(helmet.scale)
  const deck = part('Board', equipment)
  const outfits = ['Ski', 'Board'].map((type, i) => {
    // A higher waist blend lets the coat drape over the seat. Each
    // trouser half follows the pelvis above its last independent fold.
    const fitted = miniature && type === 'Ski'
    const seatBlend: [number, number] = fitted ? [-0.289, -0.18] : [-0.23, -0.038]
    const torso = garment(
      geometry(i ? 'Anorak' : 'Jacket'),
      i && style !== 'original' && !poly ? fabric : jacket,
      0.035,
      fitted ? 0.192 : 0.126,
    )
    torso.name = i ? 'Anorak' : 'Jacket'
    root.add(torso)
    const pants = geometry(type + 'Leg')
    const sleeve = geometry(type + 'Arm')
    const sides = [-1, 1].map((side) => {
      const leg = garment(pants, fabric, -0.45, 0.154, side, seatBlend)
      const arm = garment(sleeve, fabric, -0.3, 0.126, side)
      leg.name = type + 'Leg'
      arm.name = type + 'Arm'
      root.add(leg, arm)
      return { arm, leg }
    })
    return { torso, sides }
  })
  const sides = [-1, 1].map((side) => ({
    side,
    skiBoot: part('Boot'),
    boardBoot: part('BoardBoot'),
    glove: part('Glove', fabric),
    ski: part('Ski', equipment),
    pole: part('Pole', miniature ? enamel : hard),
  }))
  for (const { skiBoot, ski } of sides) {
    if (miniature) skiBoot.scale.set(0.793, 0.921, 0.889)
    if (style !== 'original') ski.scale.set(miniature ? 0.97 : 1.05, 1, miniature ? 1 : 1.035)
  }

  // Shared joint targets in the rider's local frame. Reuse across frames.
  const anchors = {
    hips: new T.Vector3(),
    chest: new T.Quaternion(),
    pelvis: new T.Quaternion(),
    gripPoint: new T.Vector3(),
    localUp: new T.Vector3(),
  }
  return {
    anchors,
    miniature,
    root,
    pack,
    packFit,
    helmet,
    lens,
    guardShell,
    deck,
    outfits,
    sides,
    uniforms,
    style,
  }
}

export type RiderRig = ReturnType<typeof buildRig>
