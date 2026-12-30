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

// A chalet has two snow profiles. Hold the alternate only for the lifetime
// of this visible tile, so a round trip never rebuilds its normals or frees
// and re-uploads its buffers. The rear and front have separate draw ranges.
type Profile = { front: T.BufferGeometry; back: T.BufferGeometry }
interface Tile {
  users: number
  profiles: Map<boolean, Profile>
}
const tiles = new WeakMap<T.BufferGeometry, Tile>()

function releaseProfile({ front, back }: Profile) {
  // The shared topology lives for the whole renderer.
  back.setIndex(null)
  front.setIndex(null)
  back.dispose()
  front.dispose()
}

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
  // Reuse per-look mesh identity as well as its geometry. This lets
  // Three retain bindings when the dial comes back to a visible tile.
  const mounted = new WeakMap<T.BufferGeometry, { mesh: T.Mesh; rear: T.Mesh }>()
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
      const owner = shared && tile ? tiles.get(tile.mesh.geometry) : undefined
      const cached = owner?.profiles.get(miniature)
      const reusable = cached && mounted.get(cached.front)
      const mesh =
        reusable?.mesh ??
        (cached
          ? new T.Mesh(cached.front, ground)
          : yield* buildPiste(
              ground,
              start,
              start + length,
              nearby,
              miniature,
              source && tile
                ? { geometry: tile.mesh.geometry, miniature: source.miniature, shared }
                : undefined,
            ))
      const crossing = mountain === 'pass' && i % 3 === 0 ? liftProfile(i, miniature) : null
      // Looking down exposes the ground behind the start, even in the park.
      // Share the terrain buffers and keep only the draw range independent.
      mesh.receiveShadow = true
      const existing =
        cached ??
        (tile?.mesh.geometry === mesh.geometry ? owner?.profiles.get(!miniature) : undefined)
      const rear =
        reusable?.rear ??
        (existing ? new T.Mesh(existing.back, ground) : sharePiste(mesh.geometry, ground))
      if (shared) {
        // An incremental build may have outlived the source tile.
        const group = owner?.users ? owner : { users: 0, profiles: new Map<boolean, Profile>() }
        group.profiles.set(miniature, existing ?? { front: mesh.geometry, back: rear.geometry })
        tiles.set(mesh.geometry, group)
        mounted.set(mesh.geometry, { mesh, rear })
      }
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
      if (shared) tiles.get(mesh.geometry)!.users++
      attach(mesh, rear)
    },
    ({ mesh, rear }) => {
      scene?.remove(mesh, rear)
      if (!shared) return releaseProfile({ front: mesh.geometry, back: rear.geometry })
      const group = tiles.get(mesh.geometry)!
      if (--group.users) return
      for (const profile of new Set(group.profiles.values())) {
        tiles.delete(profile.front)
        releaseProfile(profile)
      }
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
