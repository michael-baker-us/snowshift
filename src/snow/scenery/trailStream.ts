import * as T from 'three/webgpu'
import type { ArtStyle } from '../../shared/art.ts'
import { random } from '../../shared/math.ts'
import type { Prop } from '../types.ts'
import { mountain } from '../terrain/park.ts'
import { length } from '../terrain/course.ts'
import { treeForm } from '../terrain/woodland.ts'
import { buildPiste, sharePiste } from '../surface/piste.ts'
import { liftProfile } from './lift.ts'
import { forestMargins, type Canopy } from './margins.ts'
import { streamCourse } from './visibility.ts'

// Disposing a geometry also deletes its vertex buffers from the renderer.
// A mobile tile stays alive until both active and incoming views release it.
const tileUsers = new WeakMap<T.BufferGeometry, number>()

export interface PisteSource {
  miniature: boolean
  templates: ReadonlyMap<number, Prop[]>
  tiles: ReadonlyMap<
    number,
    { mesh: T.Mesh; rear: T.Mesh; margins: ReturnType<typeof forestMargins> }
  >
  rebuilt: boolean
}

// Terrain and tree placement need neither textures nor a GPU. At startup
// they can stream while both are in flight. Live styles bind before priming.
export function createTrail(style: ArtStyle, shared: boolean) {
  const miniature = style === 'miniature'
  let scene: T.Object3D | undefined
  let ground: T.Material | undefined
  const winterForms = new WeakMap<Prop, Canopy>()
  let source: PisteSource | undefined
  // The tile just beyond the horizon may have started generating
  // before the material arrived and finished after binding the scene.
  function attach(mesh: T.Mesh, rear: T.Mesh) {
    if (!scene || !ground) return
    mesh.material = rear.material = ground
    scene.add(mesh, rear)
  }
  const stream = streamCourse(
    function* (i, items, nearby) {
      const start = i * length
      const tile = source?.tiles.get(i)
      const mesh = yield* buildPiste(
        ground,
        start,
        start + length,
        nearby,
        miniature,
        source && tile
          ? { geometry: tile.mesh.geometry, miniature: source.miniature, shared }
          : undefined,
      )
      const crossing = mountain === 'pass' && i % 3 === 0 ? liftProfile(i, miniature) : null
      // Looking down exposes the ground behind the start, even in the park.
      // Share the terrain buffers and keep only the draw range independent.
      const rear =
        tile?.mesh.geometry === mesh.geometry
          ? new T.Mesh(tile.rear.geometry, ground)
          : sharePiste(mesh.geometry, ground)
      rear.receiveShadow = true
      rear.visible = false
      if (style !== 'original') {
        const forms = random(i * 169 + 719)
        for (const p of items)
          if (p.type === 'Snag' || p.type === 'Birch') {
            const form = treeForm(p.x, p.d, forms)
            form.width *= 0.97
            winterForms.set(p, { x: p.x, y: p.y, d: p.d, scale: p.scale * 0.92, form })
          }
      }
      return { mesh, rear, items, margins: tile?.margins ?? forestMargins(i, items), crossing }
    },
    ({ mesh, rear }) => {
      if (shared) tileUsers.set(mesh.geometry, (tileUsers.get(mesh.geometry) ?? 0) + 1)
      attach(mesh, rear)
    },
    ({ mesh, rear }) => {
      scene?.remove(mesh, rear)
      if (shared) {
        const users = tileUsers.get(mesh.geometry)! - 1
        tileUsers.set(mesh.geometry, users)
        if (users) return
      }
      // The shared topology lives for the whole renderer. Three otherwise
      // destroys its GPU buffer whenever an individual tile is retired.
      rear.geometry.setIndex(null)
      mesh.geometry.setIndex(null)
      rear.geometry.dispose()
      mesh.geometry.dispose()
    },
    (i) => source?.templates.get(i),
  )
  return {
    stream,
    winterForms,
    get source() {
      return source
    },
    set source(value: PisteSource | undefined) {
      source = value
    },
    bind(target: T.Object3D, material: T.Material) {
      scene = target
      ground = material
      for (const { mesh, rear } of stream.live.values()) attach(mesh, rear)
    },
  }
}
