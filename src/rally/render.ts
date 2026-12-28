import { escapeView } from '../game/escapeView.ts'
import type { Escape } from '../game/escape.ts'
import { raceCars } from './pack.ts'
import type { GrandPrix } from '../game/grandPrix.ts'
import { type Car } from '../game/vehicles.ts'
import { loadCloudDeck } from '../shared/textures.ts'
import { orbit } from '../game/links.ts'
import * as T from 'three/webgpu'
import {
  pass,
  uniform,
  renderGroup,
  cameraPosition,
  positionWorld,
  densityFogFactor,
  fog,
  normalize,
  mix,
  vec3,
  float,
} from 'three/tsl'
import { isometricCamera } from '../shared/isometric.ts'
import { artPass } from '../shared/artPass.ts'
import { createRenderer, pixelRatio, style } from '../shared/renderer.ts'
import { optics, projectFlow } from '../shared/optics.ts'
import { loadClouds } from '../shared/clouds.ts'
import { atmosphere } from '../sea/sky.ts'
import { approach, clamp } from '../shared/math.ts'
import { stageFloor, highlands } from './land.ts'
import { forest } from './forest.ts'
import { scenery } from './scenery.ts'
import { signage } from './signs.ts'
import { chassis, poseCar, type Chassis } from './chassis.ts'
import { vehicle } from './car.ts'
import { dust } from './dust.ts'
import { fallLine } from './plunge.ts'
import { center, position, ground, downhill, racing } from './stage.ts'
import type { RallyCar } from './drive.ts'
import chopURL from '../assets/chop.png'

export async function rallyView(
  canvas: HTMLCanvasElement,
  showcase = false,
  model: Car = 'apex',
  pack?: GrandPrix,
  readEscape?: () => Escape,
) {
  const seat = model === 'bison' ? 0.39 : model === 'strada' ? -0.05 : 0
  const [{ renderer, artQuality, mobile, lite, gpu, stats }, [cloud, thin], chop, land, deck] =
    await Promise.all([
      createRenderer(canvas, 1.06),
      loadClouds(),
      new T.TextureLoader().loadAsync(chopURL),
      stageFloor(pack?.rivals.length),
      loadCloudDeck(style),
    ])
  chop.wrapS = chop.wrapT = T.RepeatWrapping
  const scene = new T.Scene()
  const slide =
    readEscape && escapeView(scene, readEscape, fallLine, (x, d) => ground(d, x), mobile || lite)
  const camera = new T.PerspectiveCamera(58, 1, 0.085, 2360)
  const air = atmosphere(cloud, thin, mobile || lite, deck, 'rally')
  // Capture the hemisphere seen in the hood or rear glass. Layers omit the
  // car, particles and fine gravel, so the probe cannot reflect itself.
  const size = mobile ? 192 : 352
  const probe =
    lite || style === 'poly'
      ? null
      : new T.RenderTarget(size, size, {
          type: gpu ? T.HalfFloatType : T.UnsignedByteType,
          generateMipmaps: true,
          minFilter: T.LinearMipmapLinearFilter,
        })
  const mirror = new T.PerspectiveCamera(120, 1, 0.14, 2280)
  mirror.layers.set(1)
  const slipstream = uniform(new T.Vector4())
  const overheadCar = uniform(new T.Vector4())
  const [car, trees, hills, signs] = await Promise.all([
    vehicle(air, chop, model, probe?.texture),
    forest(mobile || lite, air.time, slipstream, overheadCar),
    highlands(),
    downhill ? [] : signage(air.time),
  ])
  const props = scenery(air.time, trees, signs)
  // Project the moving cloud layers along the same light vector as the shadows.
  land.mat.colorNode = land.mat.colorNode!.mul(air.column.mul(0.52).add(0.48))
  const debris = dust(chop, mobile || lite, air.sun, land.spill)

  const sun = new T.DirectionalLight(0xffddac, 5.42)
  const ambient = new T.HemisphereLight(0xcfe3ff, 0xcf9464, 1.92)
  renderer.shadowMap.enabled = !lite
  renderer.shadowMap.type = T.PCFShadowMap
  for (const object of [sun, ambient, air.mesh, hills])
    object.traverse((child) => child.layers.enable(1))
  sun.shadow.autoUpdate = false
  sun.castShadow = !lite
  sun.shadow.mapSize.setScalar(mobile || !gpu ? 1024 : 2048)
  sun.shadow.radius = 1.65
  sun.shadow.bias = -0.00022
  sun.shadow.normalBias = 0.033
  Object.assign(sun.shadow.camera, { left: -36, right: 36, bottom: -36, top: 36, near: 2, far: 182 })
  sun.shadow.camera.updateProjectionMatrix()
  scene.add(air.mesh, car.rig.root, hills, debris.mesh, sun, sun.target, ambient, land.road, props.root)
  const rivals = pack && raceCars(scene, pack, car.rig, model)
  let ghost: Chassis | undefined
  function showGhost(b?: RallyCar) {
    if (!b) {
      if (ghost) ghost.root.visible = false
      return
    }
    if (!ghost) {
      const material = new T.MeshBasicMaterial({
        color: 0x75ecff,
        transparent: true,
        opacity: 0.24,
        depthWrite: false,
      })
      ghost = chassis(
        new T.Mesh(car.rig.shell.geometry, material),
        new T.Mesh(car.rig.wheels[0].geometry, material),
        b.setup.tyre,
      )
      scene.add(ghost.root)
    }
    ghost.root.visible = true
    poseCar(ghost, b)
  }
  const view = normalize(positionWorld.sub(cameraPosition))
  const glow = view.dot(air.sun).max(0).pow(7)
  const haze = mix(vec3(0.274, 0.39, 0.51), vec3(0.96, 0.766, 0.575), glow)
  const density = float(0.00305).add(glow.mul(0.0017)).add(view.y.negate().max(0).mul(0.002))
  // Fog changes with the camera, even for static batches whose material
  // uniforms stay cached between draws (rocks, gravel and course signs).
  const fogScale = uniform(1).setGroup(renderGroup)
  scene.fogNode = fog(haze, densityFogFactor(density.mul(fogScale)))
  const flow = new T.Vector3()
  const art = artPass(renderer, scene, camera)
  const post =
    !art && gpu && !lite
      ? optics(renderer, camera, pass(scene, camera), 'gravel', mobile, { flow })
      : undefined
  let quality = 1,
    frames = 0,
    elapsed = 0
  function resize() {
    renderer.setDrawingBufferSize(innerWidth, innerHeight, pixelRatio(1.5, 1800000, quality))
    camera.aspect = innerWidth / innerHeight
    camera.updateProjectionMatrix()
  }
  addEventListener('resize', resize)
  resize()
  let yaw = 0,
    base = ground(0, 0),
    pitch = 0,
    lastTime = 0,
    lastPenalty = 0,
    age = 0,
    ease = 0
  const target = new T.Vector3()
  let captured = -Infinity,
    previousHood = false
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches
  return (
    b: RallyCar,
    dt: number,
    preview: boolean,
    mode: 'Chase' | 'Hood' | 'Isometric',
    rival?: RallyCar,
    replay = false,
  ) => {
    showGhost(rival)
    age += dt
    elapsed += dt
    frames++
    if (elapsed > 1.24) {
      const fps = frames / elapsed
      if (stats) document.title = Math.round(fps) + ' FPS · ' + canvas.dataset.renderer
      const q = artQuality?.(fps) ?? clamp(quality + (fps < 35 ? -0.1 : fps > 54 ? 0.045 : 0), 0.63, 1)
      if (q !== quality && style !== 'pixel') {
        quality = q
        resize()
      }
      frames = elapsed = 0
    }
    air.update(age, 0, 0.24, 0, racing ? 9.4 : downhill ? 16.75 : 14.27, 0)
    const nearby = rivals?.(b, replay)
    land.update(b, nearby)
    car.update(b)
    debris.update(b, dt, nearby)
    const p = position(b.s, b.r)
    slipstream.value.set(p.x, p.z, b.heading, Math.min(1, Math.abs(b.speed) / 18) * (1 - b.air))
    const portrait = clamp(1.35 - camera.aspect, 0, 1)
    // Follow the direction of travel through slides. Look a little into
    // the upcoming bend without steering the car towards the racing line.
    const reset = !b.time || b.time < lastTime || b.penalty - lastPenalty >= 4
    lastTime = b.time
    lastPenalty = b.penalty
    const drift = Math.atan2(b.slide, Math.max(5, b.speed))
    const desired = p.a + b.yaw * 0.83 + drift * 0.57
    yaw = reset ? desired : approach(yaw, desired, 7.9, dt)
    ease = preview ? 1 : approach(ease, 0, 5, dt)
    const lead = center(b.s + Math.min(22, b.speed * 0.57)).a - p.a
    const aim = yaw + clamp(lead * 0.27 + b.yawRate * 0.082, -0.16, 0.16) * (1 - ease)
    const lane = downhill ? b.r : clamp(b.r, -4, 4)
    const grade = downhill
      ? clamp((ground(b.s + 17, lane) - ground(b.s - 6, lane)) / 23, -0.68, -0.12)
      : (ground(b.s + 9, lane) - ground(b.s - 3, lane)) / 12
    pitch = reset ? grade : approach(pitch, grade, downhill ? 6.4 : 11, dt)
    const flight = downhill ? clamp(b.y - ground(b.s, b.r), 0, 5) : 0
    const projected = b.y - flight * 0.27 + clamp(b.vy * 0.042, -0.31, 0.31)
    base = reset ? b.y : approach(base, projected, 17, dt)
    const a =
      yaw +
      (replay ? 0.54 * Math.cos(age * 0.45) : 0) +
      ease * (orbit ?? 0.32 + 0.064 * Math.cos(age * 0.24) - portrait * 0.37)
    const reach =
      (downhill ? 8.08 + flight * 0.43 : 7.48) +
      portrait * 1.55 +
      b.speed * 0.019 -
      ease * 0.36 +
      portrait * ease * 1.67
    const shake = reduced ? 0 : b.impact ** 3 * 0.18 * Math.sin(age * 63)
    const hood = mode === 'Hood'
    const overhead = mode === 'Isometric'
    overheadCar.value.set(p.x, b.y + 0.8, p.z, Number(overhead))
    fogScale.value = overhead ? 0.24 : 1
    if (overhead) {
      isometricCamera(camera, target, {
        x: p.x,
        y: base + 0.6,
        z: p.z,
        heading: p.a,
        grade: pitch,
        span: 31 + Math.min(23, Math.abs(b.speed) * 0.67),
        orbit: preview ? (orbit ?? -0.73) : 0,
        preview,
      })
    } else if (hood && !preview) {
      camera.position.set(
        p.x + Math.sin(b.heading) * 0.86,
        b.y + 1.44 + seat + b.pitch,
        p.z - Math.cos(b.heading) * 0.86,
      )
      target.set(
        p.x + Math.sin(b.heading) * 24,
        b.y + 1.26 + seat + pitch * 24 + b.pitch * 2,
        p.z - Math.cos(b.heading) * 24,
      )
      camera.fov = 74 + b.speed * 0.19
    } else {
      camera.position.set(
        p.x - Math.sin(a) * reach,
        base +
          (racing ? 3.52 : downhill ? 3.7 + flight * 0.58 : 2.87) +
          seat +
          portrait * 0.51 -
          pitch * reach -
          ease * 1.13 +
          shake,
        p.z + Math.cos(a) * reach,
      )
      // Once sideways, the ground below the camera can be several metres
      // above the wheels. Raise the eye but keep the car in the frame.
      const rear = b.s - Math.cos(a - p.a) * reach
      const side = b.r - Math.sin(a - p.a) * reach
      const lift = Math.max(0, ground(rear, side) + 1.05 - camera.position.y)
      camera.position.y += lift
      const look =
        orbit !== undefined ? 0 : ((1 - ease) * (4.5 + b.speed * 0.091) + ease * 0.65) / (1 + lift)
      target.set(
        p.x + Math.sin(aim) * look,
        base +
          0.48 +
          seat * 0.54 +
          look * ((downhill ? 0.27 : 0.08) + pitch) +
          ease * (0.67 - 0.52 * portrait),
        p.z - Math.cos(aim) * look,
      )
      camera.fov =
        (racing ? 57 : downhill ? 60 : 51) +
        portrait * 16 +
        (reduced ? 0 : Math.min(16, b.speed * 0.42)) -
        ease * 6
    }
    if (showcase && !overhead) {
      const offset = Math.max(0, 1 - portrait)
      target.x -= Math.cos(a) * offset * 1.22
      target.z -= Math.sin(a) * offset * 1.22
      target.y -= portrait * (orbit === undefined ? 1.1 : 1.45) + 0.32
    }
    if (!overhead) {
      camera.lookAt(target)
      camera.updateProjectionMatrix()
    }
    slide?.(camera, b.r, b.y, b.s, age, preview, overhead)
    air.mesh.position.copy(camera.position)
    hills.position.copy(camera.position)
    sun.target.position.set(p.x + Math.sin(p.a) * 14, b.y, p.z - Math.cos(p.a) * 14)
    sun.position.copy(sun.target.position).addScaledVector(air.sun.value, 87)
    props.update(b.s, false)
    if (probe && (age - captured >= (mobile ? 1 / 24 : 1 / 45) || hood !== previousHood)) {
      previousHood = hood
      captured = age
      const along = hood ? 1.53 : -1.65
      mirror.position.set(
        p.x + along * Math.sin(b.heading),
        b.y + (hood ? 1.14 : 1.46),
        p.z - along * Math.cos(b.heading),
      )
      mirror.rotation.set(hood ? 0.46 : 1.39, -b.heading, 0, 'YXZ')
      mirror.updateMatrixWorld()
      car.mirror.value.multiplyMatrices(mirror.projectionMatrix, mirror.matrixWorldInverse)
      props.update(b.s, true)
      renderer.setRenderTarget(probe)
      renderer.render(scene, mirror)
      renderer.setRenderTarget(null)
      props.update(b.s, false)
    }
    sun.shadow.needsUpdate = !lite
    if (art) art.render(overhead ? camera.position.distanceTo(target) : hood && !preview ? 16 : reach)
    else if (post) {
      const rush = reduced || preview || replay ? 0 : clamp((b.speed - 10) / 21, 0, 1)
      const sin = Math.sin(b.heading),
        cos = Math.cos(b.heading)
      camera.updateMatrixWorld()
      projectFlow(
        flow,
        camera,
        sin * b.speed + cos * b.slide,
        b.vy,
        -cos * b.speed + sin * b.slide,
        rush,
      )
      post.render()
    } else renderer.render(scene, camera)
  }
}
