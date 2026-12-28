import { spray } from './spray.ts'
import * as T from 'three/webgpu'
import { densityFogFactor, fog, mix, pass, screenUV, smoothstep, vec4 } from 'three/tsl'
import { bloom } from 'three/addons/tsl/display/BloomNode.js'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { createRenderer, pixelRatio } from '../shared/renderer.ts'
import { loadClouds } from '../shared/clouds.ts'
import { atmosphere } from './sky.ts'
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
import { waveHeight } from './swell.ts'
import model from '../assets/cutter.glb?url'
import { cliffs, loadCoast } from './cliffs.ts'
import { modelMesh } from '../shared/models.ts'
import chopURL from '../assets/chop.png'

export interface View {
  mode: 'Chase' | 'Deck' | 'Orbit'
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

export async function renderSea(canvas: HTMLCanvasElement) {
  const scene = new T.Scene()
  const camera = new T.PerspectiveCamera(51, 1, 0.18, 2800)
  const mirrorCam = camera.clone()
  const loader = new T.TextureLoader()
  const [{ renderer, gpu, mobile, lite: requestedLite, stats }, asset, chop, coast, [clouds, thin]] =
    await Promise.all([
      createRenderer(canvas, 1.1),
      new GLTFLoader().loadAsync(model),
      loader.loadAsync(chopURL),
      loadCoast(loader),
      loadClouds(),
    ])
  const lite = !gpu || requestedLite
  renderer.shadowMap.enabled = !lite
  renderer.shadowMap.type = T.PCFShadowMap
  chop.wrapS = chop.wrapT = T.RepeatWrapping
  const air = atmosphere(clouds, thin, mobile || lite)
  const mirror = new T.RenderTarget(384, 256, { type: lite ? T.UnsignedByteType : T.HalfFloatType })
  const fft = lite ? null : windSea(renderer, air, mobile)
  const wind =
    fft?.textures ?? windTexture(await bytes(new URL('../assets/windsea.bin', import.meta.url)))
  const shelter = coastalShadow(mobile || lite ? 1024 : 2048)
  const lights = coastalLights(scene, air, shelter.sunlight.mul(air.column))
  const oceanView = ocean(air, chop, mirror.texture, mobile || lite, wind, lights)
  const land = cliffs(coast, modelMesh(asset.scene, 'Talus').geometry, air, lights)
  land.traverse((object) => object.layers.enable(landLayer))
  scene.add(land)
  const port = channel(scene, asset.scene, chop, air, lights)
  const particles = spray(chop, air, mobile)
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
  let post: T.RenderPipeline | undefined
  if (!lite) {
    const beauty = pass(scene, camera)
    const hdr = beauty.getTextureNode('output')
    const glow = bloom(hdr, 0.18, 0.35, 1.09)
    glow.setResolutionScale(mobile ? 0.25 : 0.38)
    const vignette = mix(1, 0.67, smoothstep(0.24, 0.77, screenUV.sub(0.5).length()))
    post = new T.RenderPipeline(renderer, vec4(hdr.rgb.add(glow.rgb).mul(vignette), 1))
  }
  let quality = 1,
    elapsed = 0,
    frames = 0
  function resize() {
    const w = innerWidth,
      h = innerHeight
    camera.aspect = w / h
    renderer.setPixelRatio(quality * pixelRatio(mobile ? 1.7 : 1.5, 2048000))
    renderer.setSize(w, h, false)
    mirror.setSize(Math.round(w * (mobile ? 0.78 : 0.57)), Math.round(h * (mobile ? 0.78 : 0.57)))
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
        const next = clamp(quality + (fps < 33 ? -0.09 : fps > 53 ? 0.035 : 0), 0.62, 1)
        if (next !== quality) {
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
    port.update(b)
    fft?.update(b.time)
    oceanView.update(b)
    fill.color.copy(air.ambient.value)
    fill.intensity = 1.83 - view.storm * 0.54
    fill.groundColor.copy(air.ambient.value).multiplyScalar(0.23)
    sun.target.position.set(b.x, 0, b.z)
    sun.position.copy(sun.target.position).addScaledVector(air.sun.value, 50)
    const snap = mode !== view.mode || dt === 0 || b.time < dt * 1.5
    mode = view.mode
    const portrait = clamp((1.24 - camera.aspect) * 1.6, 0, 1)
    const bridge = mode === 'Deck'
    yaw = snap ? b.heading : approach(yaw, b.heading, bridge ? 10 : 4, dt)
    base = snap ? b.y : approach(base, b.y, reduced.matches ? 1.2 : 2.8, dt)
    const a = yaw + view.angle
    if (bridge) {
      eye.set(0, 6.09, -4.96).applyQuaternion(port.ship.quaternion).add(port.ship.position)
      target
        .copy(eye)
        .add(
          new T.Vector3(
            Math.sin(a),
            b.pitch * (reduced.matches ? 0.08 : 0.5) + view.elevation - 0.17,
            -Math.cos(a),
          ),
        )
    } else {
      const reach = (31 + portrait * 9) * view.zoom
      const clear = boomLength(b.x, b.z, a, reach)
      boom = snap ? clear : Math.min(clear, approach(boom, clear, 2.9, dt))
      const rise = view.elevation * reach + 0.73 * (reach - boom)
      const fwd = mode === 'Chase' ? 5 * (1 - Math.min(1, Math.abs(view.angle) * 1.9)) : 0
      eye.set(b.x - Math.sin(a) * boom, base + rise + 2, b.z + Math.cos(a) * boom)
      target.set(b.x + fwd * Math.sin(yaw), base + 5.6, b.z - fwd * Math.cos(yaw))
    }
    eye.y = Math.max(eye.y, waveHeight(eye.x, eye.z, b.time, b.swell) + 0.81)
    camera.position.copy(eye)
    camera.fov = bridge ? 69 : 44 + portrait * 14 + Math.abs(b.speed) * 0.21
    camera.updateProjectionMatrix()
    camera.lookAt(target)
    air.mesh.position.copy(eye)
    shelter.update(renderer, scene, air.sun.value)
    lights.update(b.time, day, port.ship, eye)
    // Render only above-water scenery into a smaller mirrored camera.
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
    particles.update(b, eye, view.rain, dt)
    sun.shadow.needsUpdate = !lite
    if (post) post.render()
    else renderer.render(scene, camera)
  }
  return draw
}
