import * as T from 'three/webgpu'

// Warp the illustrated crown around the stem. The narrower side shells
// catch oblique views and shadows while leaving the main silhouette intact.
export function artTree(variant: number, winter: boolean, miniature = false, near = true) {
  const geometry = new T.BufferGeometry()
  const positions: number[] = [],
    uv: number[] = [],
    branch: number[] = [],
    indices: number[] = []
  const height = winter ? 11.3 : 13.8
  const width = miniature ? (variant === 1 ? 5.38 : 6.49) : winter ? 8.6 : 9.2
  const columns = 6
  // Shells are straight vertically. Only the wind needs intermediate rows.
  const rows = near ? 5 : 3
  for (let side = -1; side <= 1; side++) {
    const angle = (side * Math.PI) / 3
    const span = width * (side && winter ? 0.77 : 1)
    for (let j = 0; j <= rows; j++) {
      const v = j / rows
      for (let i = 0; i <= columns; i++) {
        const u = i / columns
        const x = (u - 0.5) * span * (1 + (variant - 1) * 0.12)
        const z = -x * x * 0.125
        const y = height * v - 0.38 - Math.abs(side) * v * (miniature ? 1.03 : 0.32)
        const k = positions.length / 3
        positions.push(
          x * Math.cos(angle) + z * Math.sin(angle),
          y,
          z * Math.cos(angle) - x * Math.sin(angle),
        )
        uv.push(side < 0 ? 1 - u : u, v)
        branch.push(miniature && variant === 1 ? 1 : 0, 0)
        if (i && j) indices.push(k - columns - 2, k - columns - 1, k, k - columns - 2, k, k - 1)
      }
    }
  }
  geometry.setAttribute('position', new T.Float32BufferAttribute(positions, 3))
  geometry.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
  if (winter) geometry.setAttribute('branch', new T.Float32BufferAttribute(branch, 2))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  return geometry
}
