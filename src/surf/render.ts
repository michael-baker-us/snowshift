import * as T from 'three/webgpu'
import { densityFogFactor, fog } from 'three/tsl'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { createRenderer, pixelRatio, style } from '../shared/renderer.ts'
import { loadCloudDeck, textures } from '../shared/textures.ts'
import { loadClouds } from '../shared/clouds.ts'
import { atmosphere } from '../sea/sky.ts'
import { artPass } from '../shared/artPass.ts'
import { isometricCamera } from '../shared/isometric.ts'
import { approach, clamp } from '../shared/math.ts'
import { preview as poster } from '../game/links.ts'
import { loadProfile, paints } from '../game/career.ts'
import { surfKit } from '../game/vehicleAssets.ts'
import { surferRig } from './rider.ts'
import { breaker } from './water.ts'
import { coast } from './coast.ts'
import { spray } from './spray.ts'
import { surface } from './wave.ts'
import type { Surfer } from './physics.ts'
import chopURL from '../assets/chop.png'

export async function renderSurf(canvas: HTMLCanvasElement) {
  const [{ renderer, artQuality, lite, stats }, kit, [clouds, thin], deck, chop] = await Promise.all(
    [
      createRenderer(canvas, 1.02),
      new GLTFLoader().loadAsync(surfKit.href),
      loadClouds(),
      loadCloudDeck(style),
      textures.loadAsync(chopURL),
    ],
  )
  chop.wrapS = chop.wrapT = T.RepeatWrapping
  const scene = new T.Scene()
  const camera = new T.PerspectiveCamera(56, 1, 0.045, 2600)
  const air = atmosphere(clouds, thin, lite, deck)
  air.strike.value.set(0.3, 0.16, -0.94)
  const sun = new T.DirectionalLight()
  const fill = new T.HemisphereLight(0xfffbfb, 0x6acadc, 1.5)
  const paint = loadProfile().paint
  const rider = surferRig(kit.scene, paint ? paints[paint]?.color : undefined, style === 'poly')
  scene.add(rider.root, air.mesh, sun, fill)
  scene.fogNode = fog(air.fogColor, densityFogFactor(air.fog))
  const water = breaker(scene, air, chop, lite, style === 'poly')
  const shore = coast(scene)
  const foam = spray(scene, lite)
  const art = artPass(renderer, scene, camera)
  const aim = new T.Vector3()
  let quality = 1,
    age = 0,
    elapsed = 0,
    frames = 0,
    cloudTime = 0
  let sweep = 0,
    base = 0,
    bank = 0
  function resize() {
    camera.aspect = innerWidth / innerHeight
    renderer.setDrawingBufferSize(innerWidth, innerHeight, pixelRatio(1.75, 2000000, quality))
  }
  resize()
  addEventListener('resize', resize)
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches
  return (
    s: Surfer,
    dt: number,
    hour: number,
    cloudSpeed: number,
    zoom: number,
    iso: boolean,
    preview: boolean,
  ) => {
    age += dt
    cloudTime += dt * cloudSpeed
    if (dt > 0) {
      frames++
      elapsed += dt
      if (elapsed > 1.4) {
        const fps = frames / elapsed
        const q =
          artQuality?.(fps) ?? clamp(quality + (fps < 34 ? -0.095 : fps > 54 ? 0.04 : 0), 0.65, 1)
        if (q !== quality && style !== 'pixel') {
          quality = q
          resize()
        }
        if (stats) document.title = Math.round(fps) + ' FPS · ' + canvas.dataset.renderer
        frames = elapsed = 0
      }
    }
    const day = air.update(cloudTime, 0.84, 0.08, 0.045, hour, 0)
    air.fog.value = 0.00225
    air.haze.value.multiplyScalar(0.68)
    sun.position.copy(air.sun.value)
    sun.color.copy(air.sunColor.value).multiplyScalar(3.6)
    fill.color.copy(air.ambient.value).multiplyScalar(1.7)
    fill.intensity = 1.05 + day * 1.26
    rider.draw(s)
    water(s, age)
    shore(s.d)
    const z = -s.d
    const bed = surface(s.x, s.d)
    const focus = bed + 0.55 * (s.y - bed)
    if (!s.time || poster) {
      base = focus
      sweep = bank = 0
    }
    base = approach(base, focus, 9, dt)
    sweep = approach(sweep, s.vx, 4.4, dt)
    bank = approach(bank, s.edge, 4, dt)
    if (iso) {
      isometricCamera(camera, aim, {
        x: s.x,
        y: s.y,
        z,
        heading: 0,
        span: 13.4,
        grade: 0,
        zoom,
        preview,
        orbit: preview ? -0.71 : -0.24,
      })
    } else {
      const tall = camera.aspect < 0.92
      const reach = (poster && tall ? 5.75 : tall ? 4.18 : 4.75) * zoom
      const offset = preview ? 1.54 : 0.35 - 0.065 * sweep
      const x = s.x + offset
      const eye = Math.max(base + (tall ? 1.55 : 1.25) * zoom, surface(x, s.d - reach) + 0.74)
      camera.position.set(x, eye, z + reach)
      camera.fov = (tall ? 67 : 54) + (reduce ? 0 : clamp((s.v - 10) * 0.89, 0, 9))
      aim.set(
        s.x +
          0.17 * sweep -
          (preview ? (poster ? (tall ? 0.98 : 2.4) : tall ? 0.6 : 1.87) : tall ? 0.09 : 0.28),
        base + (preview ? (poster && tall ? -1.91 : 0.24) : 1.11),
        z - (tall ? 1.8 : 3.1),
      )
      camera.lookAt(aim)
      if (!reduce) camera.rotateZ(bank * 0.036)
      camera.updateProjectionMatrix()
    }
    air.mesh.position.copy(camera.position)
    foam(s, camera, dt, age, 0.08 + 1.35 * Math.min(1, day * 1.7))
    if (art) art.render(camera.position.distanceTo(rider.root.position))
    else renderer.render(scene, camera)
  }
}
