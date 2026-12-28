import * as T from 'three/webgpu'
import type { Atmosphere } from '../sea/sky.ts'
import type { forest } from './forest.ts'
import { markers } from './markers.ts'
import { downhill, racing, section, sectionAt, terrain } from './stage.ts'

// Keep a short window of instanced props on the endless face. Geometry and
// materials are shared by the factory. Only each tile's instance buffers retire.
export function scenery(
  time: Atmosphere['time'],
  plant: Awaited<ReturnType<typeof forest>>,
  signs: T.Group[],
) {
  const root = new T.Group()
  const stream = downhill || racing
  const mark = downhill ? markers(time) : undefined
  const tiles = new Map<number, { trees: T.Group; signs: T.Group }>()
  function add(index: number) {
    const tile = sectionAt(index)
    if (!tile) return
    const trees = plant(tile)
    const flags = mark ? mark(tile.start) : signs[index + 1]
    flags.traverse((o) => o.layers.enable(1))
    root.add(trees, flags)
    tiles.set(index, { trees, signs: flags })
  }
  if (!stream) for (let i = 0; i < terrain.length; i++) add(i - 1)
  return {
    root,
    update(s: number, mirror: boolean) {
      const at = Math.floor(s / section)
      if (stream && !mirror) {
        for (const [index, tile] of tiles) {
          if (index >= at - 2 && index <= at + 5) continue
          for (const group of [tile.trees, tile.signs]) {
            root.remove(group)
            group.traverse((m) => {
              if (m instanceof T.InstancedMesh && (mark || group === tile.trees)) m.dispose()
            })
          }
          tiles.delete(index)
        }
        for (let i = at - 2; i <= at + 5; i++) if (!tiles.has(i)) add(i)
      }
      for (const [index, tile] of tiles) {
        const gap = index * section - s
        tile.trees.visible = mirror ? Math.abs(index - at) <= 1 : gap >= -143 && gap < 410
        tile.signs.visible = gap >= -143 && gap < 360
      }
    },
  }
}
