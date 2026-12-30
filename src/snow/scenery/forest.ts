import { buttresses } from '../crown/columns.ts'
import { roofHeight } from '../crown/contact.ts'
import type { ArtStyle } from '../../shared/art.ts'
import type { Maps } from '../rendering/renderTypes.ts'
import type { SnowWake } from '../surface/wake.ts'
import type { Air } from '../atmosphere/weather.ts'
import type { Sled } from '../physics/sled.ts'
import type { Prop, Release } from '../types.ts'
import { mountain, inPark } from '../terrain/park.ts'
import { uploadActive } from '../rendering/uploads.ts'
import * as T from 'three/webgpu'
import { treeForm } from '../terrain/woodland.ts'
import { sway, resetTree } from '../atmosphere/wind.ts'
import { flagMotion } from './gates.ts'
import { hearth } from './hearth.ts'
import { lift, liftProfile } from './lift.ts'
import { length } from '../terrain/course.ts'
import { height, center } from '../terrain/heightfield.ts'
import { random } from '../../shared/math.ts'
import { shadowRange } from '../rendering/shadows.ts'
import { surface } from '../surface/surface.ts'
import {
  branchDetail,
  fade,
  horizon,
  retain,
  sceneryEnd,
  streamCourse,
  visibility,
} from './visibility.ts'
import { snow } from '../surface/snowMaterial.ts'
import { drawRear, drawVisiblePiste } from '../surface/pisteGrid.ts'
import { buildPiste, sharePiste } from '../surface/piste.ts'
import { forestBatches } from './forestBatches.ts'
import { forestMargins, hasCanopy, type Canopy } from './margins.ts'
import { forestMaterials } from './forestMaterials.ts'

const standardPatches = new WeakMap<T.WebGPURenderer, ReturnType<typeof surface>>()
// Disposing a geometry also deletes its vertex buffers from the renderer.
// A mobile tile stays alive until both active and incoming views release it.
const tileUsers = new WeakMap<T.BufferGeometry, number>()

interface PisteSource {
  miniature: boolean
  tiles: ReadonlyMap<number, { mesh: T.Mesh; rear: T.Mesh }>
  rebuilt: boolean
}

export function forest(
  scene: T.Object3D,
  assets: T.Object3D,
  powder: T.Texture,
  atlas: T.Texture,
  wake: SnowWake,
  air: Air,
  detail: T.Texture,
  peaks: T.Texture,
  spindrift: T.Texture,
  maps: Maps | null,
  style: ArtStyle = 'original',
  phone = false,
  limited = false,
  shared?: T.WebGPURenderer,
) {
  const miniature = style === 'miniature'
  const lodgeHeight = miniature ? 0.807 : 1
  const smoke = hearth(scene, spindrift, air)
  const {
    material: ground,
    syncWake,
    displacement,
    flockLayer,
  } = snow(powder, wake, air, detail, style, !!shared, maps?.rock)
  const winterForms = new WeakMap<Prop, Canopy>()
  let source: PisteSource | undefined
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
          ? { geometry: tile.mesh.geometry, miniature: source.miniature, shared: !!shared }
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
      return { mesh, rear, items, margins: forestMargins(i, items), crossing }
    },
    ({ mesh, rear }) => {
      if (shared) tileUsers.set(mesh.geometry, (tileUsers.get(mesh.geometry) ?? 0) + 1)
      scene.add(mesh, rear)
    },
    ({ mesh, rear }) => {
      scene.remove(mesh, rear)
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
  )
  const lists = stream.live
  // Four looks use the same moving snow grid. Keep one copy of its
  // vertex/index buffers, and let each scene bind its own snow material.
  const pooled = shared && !miniature
  const layer =
    (pooled && standardPatches.get(shared)) || surface(ground, miniature, limited, !!shared)
  if (pooled) standardPatches.set(shared, layer)
  function patch(original: T.Mesh) {
    if (!pooled) return original
    const mesh = original.clone()
    mesh.material = ground
    return mesh
  }
  const patchFront = patch(layer.mesh)
  const patchWrap = patch(layer.wrap)
  scene.add(patchFront, patchWrap)
  if (miniature) scene.add(flockLayer(layer.bedHeight, layer.bedIce, phone))

  const materials = forestMaterials(ground, atlas, air, detail, peaks, maps, style)
  const { overhead, rider, eye, sightSlope, pine } = materials
  const { heaps, batches, orderShadows, put, canopy } = forestBatches(
    scene,
    assets,
    style,
    materials,
  )

  // The camera and the sun see different things. A spruce behind the
  // rider can still cast a long shadow onto their trail at sunrise.
  const view = new T.Frustum(),
    sunlight = new T.Frustum()
  const matrix = new T.Matrix4()
  const sphere = new T.Sphere()
  const corner = new T.Vector3()
  // The chase camera usually sees none of the uphill slope. Account for
  // tilted, offset, uphill and isometric views using the actual frustum.
  function uphillLimit(camera: T.PerspectiveCamera) {
    let z = camera.position.z
    for (let i = 0; i < 4; i++) {
      corner.set(i & 1 ? 1 : -1, i & 2 ? 1 : -1, 1).unproject(camera)
      z = Math.max(z, corner.z)
    }
    return -z - 0.25
  }
  function frustum(out: T.Frustum, camera: T.Camera) {
    matrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
    out.setFromProjectionMatrix(matrix, camera.coordinateSystem)
  }
  function inRange(x: number, y: number, d: number, dist: number, r: number) {
    sphere.center.set(x, y, -d)
    sphere.radius = r
    return (
      view.intersectsSphere(sphere) ||
      (dist < shadowRange.casterEnd + r && sunlight.intersectsSphere(sphere))
    )
  }
  const cliffs = mountain === 'crown' ? buttresses() : []
  const active: Prop[] = []
  let lastShed = -1
  const trees: Prop[] = []
  const piste = { miniature, tiles: lists, rebuilt: false }
  const parkView = { view, sunlight, eyeZ: 0 }
  return {
    parkView,
    ground,
    rider,
    eye,
    syncWake,
    // Keep impacts and tree movement, never the old style's meshes.
    snapshot: () => new Map(Array.from(lists, ([id, part]) => [id, part.items])),
    piste,
    prime(d: number, pause: () => Promise<void>, active?: PisteSource) {
      source = active
      return stream.prime(d, pause, undefined, shared && active ? 2 : 7)
    },
    // Only stream the standby terrain. Do not run the wind, collision,
    // particle or draw loops for a mountain that isn't on screen.
    advance(sled: Sled, headroom: boolean) {
      // A wide traverse can move both fine grids sideways at once.
      if (source?.rebuilt) return
      // Stagger the three-metre surface updates between the two views.
      // Always follow the visible tiles. Falling behind would force a
      // synchronous rebuild on the next tap, even after a long jump.
      if (
        stream.follow(sled.d, undefined, performance.now() + 1, source?.tiles) &&
        !pooled &&
        (!shared || headroom)
      )
        layer.follow(shared ? sled.d : sled.d - 1.5, lists, sled.x, sled.roof)
    },
    park() {
      source = undefined
      stream.clear()
      if (pooled) layer.detach(lists)
      else layer.reset()
      active.length = trees.length = 0
      smoke.reset()
      lastShed = -1
    },
    adopt(props: ReadonlyMap<number, Prop[]>) {
      // Drop the previous stream before it is retired. Only immutable
      // attributes already shared with this view should outlive it.
      source = undefined
      for (const [id, part] of lists) {
        const items = props.get(id)
        if (!items) continue
        // The same deterministic section can have different silhouettes.
        // Keep the new canopy geometry and take the live object state.
        for (let i = 0; i < items.length; i++) {
          const form = winterForms.get(part.items[i])
          if (form) winterForms.set(items[i], form)
        }
        part.items = items
      }
    },
    sightLine(s: Sled, camera: T.PerspectiveCamera, isometric: boolean) {
      overhead.value = Number(isometric)
      rider.value.set(s.x, s.y + 0.98, -s.d)
      eye.value.copy(camera.position)
      const dx = eye.value.x - s.x
      const dy = eye.value.y - rider.value.y
      const dz = eye.value.z + s.d
      sightSlope.value.set(dx, isometric ? dz : dy).divideScalar(Math.max(0.1, isometric ? dy : dz))
    },
    snowHeight: (x: T.Node<'float'>, d: T.Node<'float'>) =>
      layer.bedHeight(x, d).add(displacement(x, d)),
    get props() {
      return active
    },
    reset(levelChanged: boolean) {
      if (levelChanged) {
        stream.clear()
        layer.reset()
        active.length = 0
      }
      smoke.reset()
      lastShed = -1
      for (const list of lists.values())
        for (const p of list.items) {
          p.broken = p.struck = p.brushed = false
          if (p.type === 'Spruce') resetTree(p)
          if (p.type === 'Flag') p.angle = p.tension = undefined
        }
    },
    prepare(sled: Sled, time: number) {
      stream.follow(sled.d)
      piste.rebuilt = layer.follow(sled.d, lists, sled.x, sled.roof)
      active.length = trees.length = 0
      for (const l of lists.values())
        for (const p of l.items) {
          // The broad phase must include objects outside the field of view.
          if (!p.broken && Math.abs(p.d - sled.d) < 9 && Math.abs(p.x - sled.x) < 15) active.push(p)
          if (
            (p.type === 'Spruce' || p.type === 'Birch') &&
            Math.abs(p.x - sled.x) < 32 &&
            p.d - sled.d < 55
          )
            trees.push(p)
        }
      air.flow.update(time, sled, trees)
      sled.wind = air.flow.at(
        sled.x,
        sled.d,
        Math.max(0, sled.y - (sled.roof ? roofHeight : height)(sled.x, sled.d)),
      )
    },
    update(
      sled: Sled,
      time: number,
      dt: number,
      release: Release,
      camera?: T.PerspectiveCamera,
      sun?: T.DirectionalLight,
    ) {
      if (camera && sun) {
        camera.updateMatrixWorld()
        sun.updateMatrixWorld()
        sun.target.updateMatrixWorld()
        sun.shadow.updateMatrices(sun)
        parkView.eyeZ = camera.position.z
        frustum(view, camera)
        frustum(sunlight, sun.shadow.camera)
      }
      smoke.advance(dt)
      air.porch.value.w = 0
      function shed(...args: Parameters<Release>) {
        lastShed = time
        release(...args)
      }
      for (const obj of batches) obj.count = 0
      // Exponential fog transmits less than 0.1% of the light by this
      // distance. Keep streaming the full pass as the weather clears.
      const fogEnd = 2.8 / air.fogDensity.value + 20
      const limit = Math.min(sceneryEnd, fogEnd)
      for (const c of cliffs) {
        const dist = c.d - sled.d
        if (dist >= limit || dist < -140) continue
        if (camera && sun && !inRange(c.x, c.y + c.h * 0.5, c.d, dist, c.width * 1.4 + c.h * 0.61))
          continue
        const weight = fade(dist, Math.min(221, limit - 16), limit) * fade(-dist, 95, 140)
        put(c.name, c.x, c.y, c.d, c.yaw, c.width, c.rise, c.width, 0, 0, weight)
      }
      const uphill = camera ? uphillLimit(camera) : -Infinity
      layer.show(uphill)
      patchFront.visible = layer.mesh.visible
      patchWrap.visible = layer.wrap.visible
      for (const [i, l] of lists) {
        l.rear.visible = drawRear(l.rear.geometry, i * length, layer.back, uphill)
        const start = i * length - sled.d
        if (start > horizon) {
          l.mesh.visible = false
          continue
        }
        // Only crop complete tiles. The tile meeting the moving patch
        // already has a row cut and must keep every vertex at the seam.
        if (i * length > layer.front)
          l.mesh.visible =
            !camera ||
            !sun ||
            drawVisiblePiste(l.mesh.geometry, view, i * length - layer.front >= 108)
        if (start > limit + 12) continue
        for (const p of l.margins) {
          const dist = p.d - sled.d
          if (dist < -(inPark ? retain : 64) || dist >= limit) continue
          if (camera && sun && !inRange(p.x, p.y + 5 * p.scale, p.d, dist, 8 * p.scale + 2))
            continue
          const weight =
            (p.ridge ? visibility('Spruce', dist, p.scale) : fade(dist, 73, 118)) *
            fade(dist, fogEnd - 16, fogEnd)
          if (!weight) continue
          const wind = air.flow.at(p.x, p.d, 6 * p.scale)
          canopy(p, false, wind * p.scale * 0.042, 0, 1, 0, weight)
        }
        if (l.crossing) {
          const dist = l.crossing.d - sled.d
          // A wide isometric view can still see a crossing behind the rider.
          if (dist > -64 && dist < limit) {
            lift(
              put,
              l.crossing,
              time,
              air.flow,
              visibility('Lift', dist, 1) * fade(dist, fogEnd - 16, fogEnd) * fade(-dist, 48, 64),
              style !== 'original',
              sled.x,
              camera && sun ? (x, y, d, r) => inRange(x, y, d, dist, r) : undefined,
            )
          }
        }
        for (const p of l.items) {
          const dist = p.d - sled.d
          if (p.broken || dist < -(inPark ? retain : 64) || dist >= limit) continue
          if (camera && sun && p.type !== 'Lodge') {
            const tree = p.type === 'Spruce' || p.type === 'Birch' || p.type === 'Snag'
            const height = tree
              ? p.scale * 6
              : p.type === 'Rock'
                ? (p.rock?.top ?? p.scale) * 0.5
                : 1.8 * p.scale
            const radius = tree ? 8 * p.scale + 2 : 3 + height + 1.7 * p.scale
            if (!inRange(p.x, p.y + height, p.d, dist, radius)) continue
          }
          const weight =
            fade(-dist, 105, 163) *
            visibility(p.type, dist, p.scale) *
            fade(dist, fogEnd - 16, fogEnd)
          if (!weight) continue
          const type = p.type
          const dx = Math.abs(p.x - sled.x)
          if (
            (type === 'Spruce' || type === 'Rock') &&
            dx < 29 &&
            dist < 63 &&
            Math.abs(p.x - center(p.d)) > 8.8
          ) {
            const a = p.x * 51.32 + p.d * 27.19
            const x = p.x + Math.cos(a) * 1.12
            const d = p.d + Math.sin(a) * 1.18
            const w = air.flow.at(x, d, 0.68)
            heaps.Scrub.geometry.attributes.weatherMotion.setXYZW(
              heaps.Scrub.count,
              0,
              w * 0.021,
              0,
              0,
            )
            const scale = 0.88 + 0.42 * Math.sin(a * 1.5)
            put(
              'Scrub',
              x,
              height(x, d) + 0.19,
              d,
              a,
              scale,
              scale,
              scale,
              0,
              0,
              fade(dist, 37, 63) * fade(dx, 19, 29),
            )
          }
          if (type === 'Birch' || type === 'Snag') {
            const gust = air.flow.at(p.x, p.d, 6 * p.scale)
            const bend =
              type === 'Birch' ? gust * p.scale * (0.047 + 0.011 * Math.sin(p.x + time * 2.8)) : 0
            const pine = winterForms.get(p)
            if (pine) {
              canopy(pine, false, gust * p.scale * 0.04, 0, 1, 0, weight)
              continue
            }
            const batch = heaps[type]
            batch.geometry.attributes.weatherMotion.setXYZW(batch.count, bend, 0, 0, 0)
            put(
              type,
              p.x,
              p.y,
              p.d,
              p.yaw,
              p.scale * (1 + 0.26 * Math.cos(p.d)),
              p.scale,
              p.scale,
              Math.sin(p.x * 9) * 0.092,
              0,
              weight,
            )
            continue
          }
          if (type === 'Rock' && dist < 64 && dx < 30 && Math.abs(p.x - center(p.d)) > 14) {
            const a = p.d * 19 + p.x * 35.71
            const x = p.x + Math.sin(a) * 1.58
            const d = p.d + Math.cos(a) * 1.86
            const small = 0.24 + 0.126 * Math.sin(a * 51)
            put(
              'Rock2',
              x,
              height(x, d) + 0.154,
              d,
              a,
              small * 2.7,
              small * 1.84,
              small * 2.42,
              0,
              0,
              fade(dist, 38, 64) * fade(dx, 21, 30),
            )
          }
          if (type === 'Spruce' && hasCanopy(p)) {
            const detail = branchDetail(dist, dx, p.scale)
            const near = detail > 0
            const shedNow = near && dist > 2 && dist < 30 && dx < 15 && time - lastShed > 0.36
            sway(p, air.flow, dt, shedNow ? shed : null)
            if (near && !pine) {
              if (dist > 1 && dx < 16) smoke.tree(p, dist)
              heaps.Trunk.geometry.attributes.weatherMotion.setXYZW(
                heaps.Trunk.count,
                p.bend * p.scale,
                0,
                0,
                0,
              )
              put(
                'Trunk',
                p.x,
                p.y,
                p.d,
                p.form.yaw,
                p.scale * p.form.width,
                p.scale,
                p.scale * p.form.width,
                p.form.lean,
                0,
                detail,
              )
            }
            canopy(p, near, p.bend * p.scale, p.flex * p.scale, p.charge, detail, weight)
            continue
          }
          if (type === 'Rock' && p.rock) {
            const { variant, width, rise } = p.rock
            put(type + variant, p.x, p.y, p.d, p.yaw, width, rise, width, 0, 0, weight)
            continue
          }
          if (type === 'Lodge') {
            const sill = p.y + (miniature ? 1.545 : 1.05) * p.scale
            put(type, p.x, sill, p.d, p.yaw, p.scale, p.scale * lodgeHeight, p.scale, 0, 0, weight)
            // Only one porch spill is needed. The handoff fits between
            // consecutive lodges, even on the shortest 72 m spacing.
            if (dist > -14 && dist < 56)
              air.porch.value.set(
                p.x + Math.sin(p.yaw) * 4.25 * p.scale,
                sill + 0.07,
                -p.d + Math.cos(p.yaw) * 4.25 * p.scale,
                fade(dist, 31, 56) * fade(-dist, 8, 14),
              )
            if (dist < 100) smoke.emit(p, sill, time, dist, lodgeHeight)
            continue
          }
          if (type === 'Flag') {
            const wind = air.flow.at(p.x, p.d, 2.4)
            const attrs = heaps.Flag.geometry.attributes
            attrs.weatherMotion.setXYZW(heaps.Flag.count, ...flagMotion(p, wind, dt))
            attrs.hoist.setX(heaps.Flag.count, Math.cos(p.yaw))
          }
          put(type, p.x, p.y, p.d, p.yaw, p.scale, p.scale, p.scale, 0, 0, weight)
        }
      }
      smoke.sync()
      for (const order of orderShadows) order(camera && sun ? sunlight : undefined)
      for (const obj of batches) {
        const count = obj.count
        obj.visible = count > 0
        if (!count) continue
        const attrs = obj.geometry.attributes as Record<string, T.BufferAttribute>
        uploadActive(obj.instanceMatrix, count)
        uploadActive(attrs.rangeWeight, count)
        if (attrs.hoist) uploadActive(attrs.hoist, count)
        if (attrs.weatherMotion) uploadActive(attrs.weatherMotion, count)
        if (attrs.crownForm) uploadActive(attrs.crownForm, count)
      }
    },
  }
}
