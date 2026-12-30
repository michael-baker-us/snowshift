import { Mesh, Sprite, type Scene } from 'three/webgpu'

// Three normally submits up to 16 pipelines at once. On a phone that
// competes with the ride for the same GPU. Keep the scene's lights,
// shadows, camera and render target intact, and expose only a few objects
// to each compile. Layers let us exclude a mesh without hiding its children.
export async function compileBatches(
  scene: Scene,
  size: number,
  compile: () => Promise<void>,
  pause: () => Promise<void>,
) {
  // A timber stand or a rider can have many meshes with one material.
  // Count those together so we don't keep traversing identical programs.
  const groups = new Map<Mesh['material'], { part: Mesh | Sprite; mask: number; cull: boolean }[]>()
  scene.traverseVisible((part) => {
    if (!(part instanceof Mesh || part instanceof Sprite) || !part.layers.mask) return
    const group = groups.get(part.material) ?? []
    group.push({ part, mask: part.layers.mask, cull: part.frustumCulled })
    groups.set(part.material, group)
  })
  const materials = [...groups.values()]
  const objects = materials.flat()
  try {
    // A moving camera will leave the staged rider behind. Keep the
    // original visible set and camera identity for render-object reuse.
    for (const { part } of objects) {
      part.layers.mask = 0
      part.frustumCulled = false
    }
    for (let i = 0; i < materials.length; i += size) {
      const batch = materials.slice(i, i + size).flat()
      for (const { part, mask } of batch) part.layers.mask = mask
      await compile()
      for (const { part } of batch) part.layers.mask = 0
      await pause()
    }
  } finally {
    for (const { part, mask, cull } of objects) {
      part.layers.mask = mask
      part.frustumCulled = cull
    }
  }
}

// Bound the number of drawable frames pending on an iOS device. A fence is
// only for pacing. It never blocks input, audio or the browser's main thread.
export function frameBudget(queue: Pick<GPUQueue, 'onSubmittedWorkDone'>) {
  let outstanding = 0
  function finished() {
    outstanding--
  }
  return {
    available: () => outstanding < 2,
    submitted() {
      outstanding++
      queue.onSubmittedWorkDone().then(finished, finished)
    },
  }
}
