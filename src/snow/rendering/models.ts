import type * as T from 'three/webgpu'
import { Mesh } from 'three/webgpu'

// Named glTF meshes are part of the contract with the Blender exporters.
export function modelMesh(root: T.Object3D, name: string): T.Mesh {
  const part = modelPart(root, name)
  if (!(part instanceof Mesh)) throw new Error('Missing model mesh ' + name)
  return part
}

export function modelPart(root: T.Object3D, name: string) {
  const part = root.getObjectByName(name)
  if (!part) throw new Error('Missing model part ' + name)
  return part
}
