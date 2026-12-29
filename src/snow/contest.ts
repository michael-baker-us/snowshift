import * as T from 'three/webgpu'
import type { createRider } from './rider.ts'
import { Sled } from './physics.ts'
import { Replay } from './race.ts'

export interface ContestProgress {
  tape: Replay
  rider: Sled
}

// A gate run can replay a personal best. Free roam needs no extra rider.
export function contest(
  scene: T.Scene,
  createRival: (group: T.Group) => ReturnType<typeof createRider>,
  key?: string,
  progress?: ContestProgress,
) {
  let run = progress
  const group = new T.Group()
  if (key) scene.add(group)
  const pose = key ? createRival(group) : undefined
  if (pose) {
    const material = new T.MeshBasicMaterial({
      color: 0x4bc4ff,
      transparent: true,
      opacity: 0.34,
      depthWrite: false,
    })
    group.traverse((o) => {
      if (!(o instanceof T.Mesh)) return
      o.material = material
      o.castShadow = false
    })
  }
  return {
    reset() {
      if (!key) return
      const rider = new Sled()
      rider.setRider('skier')
      run = { tape: new Replay(key), rider }
    },
    progress: () => run,
    save: () => run?.tape.save(),
    update(player: Sled, time: number, dt: number) {
      if (!run || !pose) return
      const pos = run.tape.sample(time, player)
      group.visible = !!pos && pos.d - player.d < 150 && pos.d - player.d > -18
      if (!group.visible) return
      Object.assign(run.rider, pos)
      pose(run.rider, time, 1, dt)
    },
  }
}
