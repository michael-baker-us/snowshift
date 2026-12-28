import { loadCloudDeck, textures as loader } from '../shared/textures.ts'
import { fishingGear } from './gear.ts'
import type { Fishing } from './fishing.ts'
import { preview } from '../game/links.ts'
import { spray } from './spray.ts'
import * as T from 'three/webgpu'
import { densityFogFactor, fog, pass } from 'three/tsl'
import { optics } from '../shared/optics.ts'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { isometricCamera } from '../shared/isometric.ts'
import { artPass } from '../shared/artPass.ts'
import { createRenderer, pixelRatio, style } from '../shared/renderer.ts'
import { loadClouds } from '../shared/clouds.ts'
import { atmosphere } from './sky.ts'
import { compact } from '../shared/launch.ts'
import { bytes } from '../shared/bytes.ts'
import { windSea } from './fft.ts'
import { windTexture } from './waves.ts'
import { ocean } from './water.ts'
import { coastalShadow, landLayer } from './shelter.ts'
import { coastalLights } from './lights.ts'
import { channel } from './channel.ts'
import { boomLength } from './chart.ts'
import { clamp, approach } from '../shared/math.ts'
import type { Cutter } from './navigation.ts'
import { flotsam } from './flotsam.ts'
import type { DebrisField } from './hazards.ts'
import debrisURL from '../assets/adrift.glb?url'
import { faceHeight, slope } from './ride.ts'
import { waveHeight } from './swell.ts'
import model from '../assets/cutter.glb?url'
import { cliffs, loadCoast } from './cliffs.ts'
import { modelMesh } from '../shared/models.ts'
import chopURL from '../assets/chop.png'

export interface View {
  mode: 'Chase' | 'Deck' | 'Orbit' | 'Isometric'
  angle: number
  elevation: number
  zoom: number
  storm: number
  swell: number
  fog: number
  hour: number
  rate: number
  rain: number
  flash: number
  strike: number
}

export async function renderSea(canvas: HTMLCanvasElement, field: DebrisField | null, trip?: Fishing) {
  const loadWind = () => bytes(new URL('../assets/windsea.bin', import.meta.url))
  const riding = !!field
  const scene = new T.Scene()
  const camera = new T.PerspectiveCamera(51, 1, 0.18, riding ? 15000 : 2800)
  const mirrorCam = camera.clone()
  const [
    { renderer, artQuality, gpu, mobile, lite: requestedLite, stats },
    asset,
    chop,
    coast,
    [clouds, thin],
    debris,
    bakedWind,
    deck,
  ] = await Promise.all([
    createRenderer(canvas, 1.1),
    new GLTFLoader().loadAsync(model),
    loader.loadAsync(chopURL),
    riding ? null : loadCoast(loader),
    loadClouds(),
    riding ? new GLTFLoader().loadAsync(debrisURL) : null,
    compact ? loadWind() : null,
    loadCloudDeck(style),
  ])
  const lite = !gpu || requestedLite
  renderer.shadowMap.enabled = !lite
  renderer.shadowMap.type = T.PCFShadowMap
  chop.wrapS = chop.wrapT = T.RepeatWrapping
  const air = atmosphere(clouds, thin, mobile || lite, deck, riding ? 'wave' : 'sea')
  const seaMist = riding ? new T.Color(0.46, 0.53, 0.52) : new T.Color(0.44, 0.67, 0.87)
  // Project the storm onto the apparent horizon of the sloping wave.
  if (riding && style !== 'original') air.mesh.rotation.x = -Math.atan(slope)
  const obstacles = debris && field ? flotsam(debris.scene, field, chop) : null
  if (obstacles) {
    air.mesh.scale.setScalar(6.5)
    scene.add(obstacles.root)
  }
  const mirror = new T.RenderTarget(384, 256, { type: lite ? T.UnsignedByteType : T.HalfFloatType })
  const fft = lite ? null : windSea(renderer, air, mobile)
  const wind = fft?.textures ?? windTexture(bakedWind ?? (await loadWind()))
  const shelter = riding ? null : coastalShadow(mobile || lite ? 1024 : 2048)
  const lights = coastalLights(
    riding ? null : scene,
    air,
    shelter ? shelter.sunlight.mul(air.column) : air.column,
    style !== 'original' && style !== 'poly',
  )
  const oceanView = ocean(air, chop, mirror.texture, mobile || lite, wind, lights, field)
  if (coast) {
    const land = cliffs(coast, modelMesh(asset.scene, 'Talus').geometry, air, lights)
    land.traverse((object) => object.layers.enable(landLayer))
    scene.add(land)
  }
  const port = channel(scene, asset.scene, chop, air, lights, riding)
  const gear = trip && fishingGear(scene, port.ship, trip)
  const particles = spray(chop, air, mobile, riding)
  scene.add(particles.group)
  const sun = new T.DirectionalLight()
  Object.assign(sun, { colorNode: air.sunColor.mul(2.45).mul(lights.sunlight) })
  sun.castShadow = !lite
  sun.shadow.autoUpdate = false
  sun.shadow.mapSize.setScalar(mobile ? 768 : 1024)
  Object.assign(sun.shadow.camera, { left: -18, right: 18, top: 18, bottom: -18, near: 3, far: 103 })
  sun.shadow.camera.updateProjectionMatrix()
  sun.shadow.normalBias = 0.033
  sun.shadow.bias = -0.00024
  const fill = new T.HemisphereLight(0xc1e0ff, 0x456377, 1.3)
  scene.add(oceanView.mesh, sun, sun.target, fill, air.mesh)
  scene.fogNode = fog(air.fogColor, densityFogFactor(air.fog))
  const art = artPass(renderer, scene, camera)
  const post = lite || art ? undefined : optics(renderer, camera, pass(scene, camera), 'ocean', mobile)
  let quality = 1,
    elapsed = 0,
    frames = 0
  function resize() {
    const w = innerWidth,
      h = innerHeight
    camera.aspect = w / h
    renderer.setDrawingBufferSize(w, h, pixelRatio(1.5, 2048000, quality))
    const scale = mobile ? Math.min(0.55, Math.sqrt(160000 / (w * h))) : 0.57
    mirror.setSize(Math.round(w * scale), Math.round(h * scale))
  }
  resize()
  addEventListener('resize', resize)
  const target = new T.Vector3()
  const eye = new T.Vector3()
  let yaw = 0,
    base = 0,
    boom = 0,
    mode = ''
  const reduced = matchMedia('(prefers-reduced-motion: reduce)')
  function draw(b: Cutter, view: View, dt: number) {
    if (dt > 0) {
      elapsed += dt
      frames++
      if (elapsed > 1.3) {
        const fps = frames / elapsed
        const next =
          artQuality?.(fps) ?? clamp(quality + (fps < 33 ? -0.09 : fps > 53 ? 0.035 : 0), 0.62, 1)
        if (next !== quality && style !== 'pixel') {
          quality = next
          resize()
        }
        if (stats) document.title = Math.round(fps) + ' FPS · ' + canvas.dataset.renderer
        elapsed = frames = 0
      }
    }
    const day = air.update(b.time, b.swell, view.storm, view.fog, view.hour, view.flash)
    air.strike.value.set(Math.sin(view.strike), 0.16, -Math.cos(view.strike)).normalize()
    air.offset.value.set(Math.floor(b.time * 0.1) % 2, Math.floor(b.time * 0.05) % 2)
    if (riding) air.fog.value *= 0.54
    if (style !== 'original') {
      air.fog.value *= riding ? 0.86 : 0.56
      air.haze.value.multiply(seaMist)
    }
    obstacles?.update(b)
    port.update(b)
    gear?.(b)
    fft?.update(b.time)
    oceanView.update(b, view.mode === 'Isometric')
    fill.color.copy(air.ambient.value)
    fill.intensity = 1.83 - view.storm * 0.54
    fill.groundColor.copy(air.ambient.value).multiplyScalar(0.23)
    sun.target.position.set(b.x, riding ? b.y : 0, b.z)
    sun.position.copy(sun.target.position).addScaledVector(air.sun.value, 50)
    const snap = mode !== view.mode || dt === 0 || b.time < dt * 1.5
    mode = view.mode
    const portrait = clamp((1.24 - camera.aspect) * 1.6, 0, 1)
    const bridge = mode === 'Deck'
    const follow = riding && (mode === 'Chase' || mode === 'Isometric') ? b.heading * 0.36 : b.heading
    yaw = snap ? follow : approach(yaw, follow, bridge ? 10 : 4, dt)
    base = snap ? b.y : approach(base, b.y, reduced.matches ? 1.2 : 2.8, dt)
    if (mode === 'Isometric') {
      isometricCamera(camera, target, {
        x: b.x,
        y: base + 1.5,
        z: b.z,
        heading: yaw,
        grade: riding ? -slope : 0,
        zoom: view.zoom,
        span: preview ? (riding ? 134 : 155) : (riding ? 101 : 116) + Math.abs(b.speed) * 0.91,
        orbit: view.angle,
        preview,
      })
      eye.copy(camera.position)
      air.fog.value *= 0.15
    } else {
      // Keep the beacon and its reflection in view on portrait approaches.
      const beaconPan =
        style !== 'original' && !preview && !riding && mode === 'Chase' && !reduced.matches
          ? 0.31 * portrait * clamp(1 - b.time / 7, 0, 1) ** 2
          : 0
      const a =
        yaw + view.angle - beaconPan - (riding && mode === 'Chase' ? 0.32 - portrait * 0.13 : 0)
      if (bridge) {
        eye.set(0, 6.09, -4.96).applyQuaternion(port.ship.quaternion).add(port.ship.position)
        target
          .copy(eye)
          .add(
            new T.Vector3(
              Math.sin(a),
              b.pitch * (riding ? 1.08 : reduced.matches ? 0.08 : 0.5) + view.elevation - 0.17,
              -Math.cos(a),
            ),
          )
      } else {
        const reach = (riding ? 24 + portrait * 4 : 31 + portrait * 9) * view.zoom
        const clear = riding ? reach : boomLength(b.x, b.z, a, reach)
        boom = snap ? clear : Math.min(clear, approach(boom, clear, 2.9, dt))
        const rise = view.elevation * reach + 0.73 * (reach - boom)
        const fwd = mode === 'Chase' ? 5 * (1 - Math.min(1, Math.abs(view.angle) * 1.9)) : 0
        eye.set(b.x - Math.sin(a) * boom, base + rise + 2, b.z + Math.cos(a) * boom)
        target.set(b.x + fwd * Math.sin(yaw), base + 5.6, b.z - fwd * Math.cos(yaw))
      }
      if (riding && !bridge) {
        if (mode === 'Chase') {
          const plunge = clamp(-b.z / 77, 0, 1)
          eye.x = b.x - Math.sin(a) * boom * (0.84 - 0.24 * plunge)
          eye.z = b.z + Math.cos(a) * boom * (0.82 - 0.43 * plunge)
          eye.y += boom * (0.84 + 0.52 * plunge)
          target.y = base + 1.4
        } else eye.y += boom * 0.5
      }
      const face = riding ? faceHeight(eye.x, eye.z, b) : 0
      if (!bridge) eye.y += face
      eye.y = Math.max(
        eye.y,
        face + waveHeight(eye.x, eye.z, b.time, b.swell) + (riding ? 3 : 0.81),
      )
      if (preview) target.y -= portrait * 6.8
      camera.position.copy(eye)
      camera.fov = bridge
        ? 69
        : riding
          ? 52 + portrait * 10 + Math.abs(b.speed) * 0.13
          : 44 + portrait * 14 + Math.abs(b.speed) * 0.21
      camera.updateProjectionMatrix()
      camera.lookAt(target)
    }
    air.mesh.position.copy(eye)
    shelter?.update(renderer, scene, air.sun.value)
    lights.update(b.time, day, port.ship, eye)
    // Render only above-water scenery into a smaller mirrored camera.
    if (!riding) {
      mirrorCam.copy(camera)
      mirrorCam.position.y = -eye.y
      mirrorCam.lookAt(target.x, -target.y, target.z)
      mirrorCam.updateMatrixWorld()
      lights.mirror.value.multiplyMatrices(mirrorCam.projectionMatrix, mirrorCam.matrixWorldInverse)
      lights.clipping.value = -0.1
      air.mesh.position.copy(mirrorCam.position)
      oceanView.mesh.visible = false
      particles.group.visible = false
      renderer.setRenderTarget(mirror)
      renderer.render(scene, mirrorCam)
      renderer.setRenderTarget(null)
      lights.clipping.value = -100
      air.mesh.position.copy(eye)
      oceanView.mesh.visible = true
      particles.group.visible = true
    }
    particles.update(b, eye, view.rain, dt)
    sun.shadow.needsUpdate = !lite
    if (art) art.render(bridge ? 42 : eye.distanceTo(port.ship.position))
    else if (post) post.render()
    else renderer.render(scene, camera)
  }
  return draw
}
