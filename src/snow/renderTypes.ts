import type * as T from 'three/webgpu'

export type Scalar = T.Node<'float'>
export type SnowHeight = (x: Scalar, d: Scalar) => Scalar
export type Maps = Record<'bark' | 'barkNormal' | 'rock' | 'rockNormal' | 'timber', T.Texture>
export type Sky = T.Mesh & {
  sun: T.UniformNode<'vec3', T.Vector3>
  setLighting(hour?: number): void
  resize(portrait: number): void
  update(camera: T.PerspectiveCamera): number
}
