import {
  InstancedMesh,
  Matrix4,
  Sphere,
  type BufferGeometry,
  type Frustum,
  type Material,
  type Object3D,
} from 'three/webgpu'
import { shadowRange } from '../rendering/shadows.ts'

export interface ParkView {
  view: Frustum
  sunlight: Frustum
  eyeZ: number
}

export const venueFade = { ahead: 182, behind: 3.4 }

// Static placement, independent visibility for the camera and the sun.
// A stand outside the frame can cast a shadow across the entire jump.
export function venueBatch(
  scene: Object3D,
  geometry: BufferGeometry,
  material: Material,
  capacity: number,
  distant?: BufferGeometry,
) {
  if (!geometry.boundingSphere) geometry.computeBoundingSphere()
  const items = Array.from({ length: capacity }, () => ({
    matrix: new Matrix4(),
    bounds: new Sphere(),
  }))

  function batch(shape: BufferGeometry) {
    const mesh = new InstancedMesh(shape, material, capacity)
    mesh.frustumCulled = false
    mesh.receiveShadow = true
    scene.add(mesh)
    const order = new Int16Array(capacity).fill(-1)
    let casters = 0,
      total = 0,
      dirty = false
    mesh.onBeforeShadow = () => {
      mesh.count = casters
    }
    mesh.onAfterShadow = () => {
      mesh.count = total
    }
    return {
      order,
      add(i: number, shadow: boolean) {
        if (shadow) casters++
        if (order[total] !== i) {
          order[total] = i
          mesh.setMatrixAt(total, items[i].matrix)
          dirty = true
        }
        total++
      },
      finish() {
        mesh.visible = total > 0
        mesh.castShadow = casters > 0
        mesh.count = total
        if (dirty) mesh.instanceMatrix.needsUpdate = true
        dirty = false
      },
      reset() {
        total = casters = 0
      },
    }
  }
  const near = batch(geometry)
  const far = distant && batch(distant)
  const visible = new Uint16Array(capacity)
  return {
    set(index: number, transform: Matrix4) {
      const item = items[index]
      item.matrix.copy(transform)
      item.bounds.copy(geometry.boundingSphere!).applyMatrix4(transform)
      item.bounds.radius += 1 // wind-blown flags and animated fans
      near.order.fill(-1)
      far?.order.fill(-1)
    },
    update(count: number, d: number, { view, sunlight, eyeZ }: ParkView) {
      near.reset()
      far?.reset()
      // As in the forest, submit a prefix of the same buffer for shadows.
      let length = 0
      for (let i = 0; i < count; i++) {
        const { bounds } = items[i]
        const { center, radius } = bounds
        if (-center.z - d < shadowRange.casterEnd + radius && sunlight.intersectsSphere(bounds)) {
          submit(i, true)
        } else if (
          center.z + d <= venueFade.behind + radius &&
          eyeZ - center.z <= venueFade.ahead + radius &&
          view.intersectsSphere(bounds)
        ) {
          visible[length++] = i
        }
      }
      for (let j = 0; j < length; j++) submit(visible[j], false)
      near.finish()
      far?.finish()
      function submit(i: number, shadow: boolean) {
        const target = far && eyeZ - items[i].bounds.center.z > 80 ? far : near
        target.add(i, shadow)
      }
    },
  }
}
