import { Frustum, InstancedBufferAttribute, InstancedMesh, Matrix4, Sphere } from 'three/webgpu'

// Keep shadow casters at the front of the same GPU buffer used for the
// colour pass. The shadow draw then submits only that prefix. Sorting is
// done before upload, so neither a second upload nor a second mesh is needed.
export function shadowBatch(mesh: InstancedMesh) {
  const streams = [mesh.instanceMatrix]
  for (const attribute of Object.values(mesh.geometry.attributes)) {
    if (attribute instanceof InstancedBufferAttribute) streams.push(attribute)
  }
  const matrix = new Matrix4(),
    sphere = new Sphere()
  const geometry = mesh.geometry
  let count = 0,
    total = 0
  mesh.onBeforeShadow = () => {
    mesh.count = count
  }
  mesh.onAfterShadow = () => {
    mesh.count = total
  }
  return (sun?: Frustum) => {
    total = mesh.count
    count = total
    if (!sun || !total) return
    if (!geometry.boundingSphere) geometry.computeBoundingSphere()
    count = 0
    for (let i = 0; i < total; i++) {
      mesh.getMatrixAt(i, matrix)
      sphere.copy(geometry.boundingSphere!).applyMatrix4(matrix)
      // Leave room for shader displacement, wind and a shaken crown.
      sphere.radius += 2.5
      if (!sun.intersectsSphere(sphere)) continue
      if (count !== i) {
        for (const { array, itemSize } of streams) {
          for (let j = 0; j < itemSize; j++) {
            const a = i * itemSize + j,
              b = count * itemSize + j
            const t = array[a]
            array[a] = array[b]
            array[b] = t
          }
        }
      }
      count++
    }
  }
}
