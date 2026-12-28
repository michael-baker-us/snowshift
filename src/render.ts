import type * as T from 'three/webgpu'
import { Mesh } from 'three/webgpu'

export type Scalar = T.Node<'float'>
export type SnowHeight = (x: Scalar, d: Scalar) => Scalar
export type Maps = Record<'bark' | 'barkNormal' | 'rock' | 'rockNormal' | 'timber', T.Texture>
export type Sky = T.Mesh & {
  sun: T.UniformNode<'vec3', T.Vector3>
  setLighting(hour?: number): void
  resize(portrait: number): void
  update(camera: T.PerspectiveCamera): number
}

// Named glTF meshes are part of the contract with the Blender exporters.
export function modelMesh(root: T.Object3D, name: string): T.Mesh {
  const part = modelPart(root, name)
  if (!(part instanceof Mesh)) throw new Error('Missing model mesh ' + name)
  return part
}

export function usesWebGPU(renderer: T.WebGPURenderer) {
  return 'isWebGPUBackend' in renderer.backend && renderer.backend.isWebGPUBackend === true
}

export function modelPart(root: T.Object3D, name: string) {
  const part = root.getObjectByName(name)
  if (!part) throw new Error('Missing model part ' + name)
  return part
}
