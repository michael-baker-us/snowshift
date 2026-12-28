import { type Car } from '../game/vehicles.ts'
import { style } from '../shared/renderer.ts'
import { teamColor } from '../game/paint.ts'
import * as T from 'three/webgpu'
import {
  attribute,
  cameraPosition,
  mix,
  normalWorld,
  normalize,
  positionGeometry,
  positionWorld,
  smoothstep,
  texture,
  uniform,
  uv,
  vec3,
  vec2,
  vec4,
  float,
} from 'three/tsl'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { modelMesh } from '../shared/models.ts'
import { type Atmosphere } from '../sea/sky.ts'
import { poseCar } from './chassis.ts'
import type { RallyCar } from './drive.ts'
import { graphic } from './signs.ts'
import strada from '../assets/strada.glb?url'
import bison from '../assets/bison.glb?url'
import apex from '../assets/rally/apex.glb?url'

export async function vehicle(air: Atmosphere, chop: T.Texture, model: Car, probe?: T.Texture) {
  const { scene } = await new GLTFLoader().loadAsync({ apex, strada, bison }[model])
  const root = new T.Group()
  const shell = modelMesh(scene, model === 'apex' ? 'Apex' : model)
  const paint = new T.MeshStandardNodeMaterial({ side: T.DoubleSide })
  const base = attribute('color', 'vec3')
  const local = positionGeometry
  const kind = uv().x
  const glass = kind.sub(4).abs().mul(100).clamp(0, 1).oneMinus()
  const lamp = kind.sub(5).abs().mul(100).clamp(0, 1).oneMinus()
  const colored = kind.sub(6).abs().mul(100).clamp(0, 1).oneMinus()
  const mud = uniform(0)
  const damage = uniform(0)
  const crush = smoothstep(1.76, 2.22, local.z.negate()).mul(damage)
  const fold = local.x.mul(19).add(local.y.mul(13)).sin()
  paint.positionNode = local.add(vec3(0, fold.mul(0.042), 0.095).mul(crush))
  const coords = local.xz.add(local.y.mul(0.73))
  const grime = texture(chop, coords.mul(0.67))
    .b.mul(0.64)
    .add(texture(chop, coords.mul(2.7)).r.mul(0.53))
  const spray = texture(chop, coords.mul(vec2(5.9, 3.8))).r
  const streaks = texture(chop, coords.mul(vec2(1.6, 0.22))).g
  const height = local.y.sub(local.x.abs().mul(0.18))
  const film = smoothstep(
    0.72,
    1.08,
    grime
      .mul(0.82)
      .add(spray.mul(0.37))
      .add(streaks.mul(0.14))
      .sub(height.mul(0.82))
      .add(0.27)
      .add(mud.mul(0.34)),
  )
  const stripe = local.x.add(local.z.mul(0.48)).add(local.y.mul(0.26))
  const white = vec3(0.96, 0.97, 0.96)
  const livery = mix(vec3(0.007, 0.023, 0.052), teamColor(white), smoothstep(-0.14, -0.13, stripe))
  const flash = mix(
    livery,
    teamColor(vec3(1, 0.081, 0.007), white),
    smoothstep(0.155, 0.163, stripe.sub(0.04).abs()).oneMinus(),
  )
  const body = mix(
    flash,
    vec3(0.005, 0.63, 0.62),
    smoothstep(0.05, 0.055, stripe.add(0.26).abs()).oneMinus(),
  )
  const color = mix(base, model === 'apex' ? body : teamColor(base), colored)
  const eye = normalize(cameraPosition.sub(positionWorld))
  const reflection = normalWorld.mul(eye.dot(normalWorld).mul(2)).sub(eye)
  const canopy = texture(chop, positionWorld.xz.mul(0.018).add(reflection.xz.mul(0.32))).r
  const opening = smoothstep(0.18, 0.57, reflection.y.sub(canopy.mul(0.57)).add(0.24))
  const mirror = uniform(new T.Matrix4())
  const fallback = mix(vec3(0.041, 0.05, 0.035), air.reflectedSky(reflection), opening)
  const ray = mirror.mul(vec4(reflection, 0))
  const sample = ray.xy.div(ray.w.max(0.01)).mul(vec2(0.5, -0.5)).add(0.5)
  const edge = sample.sub(0.5).abs()
  const sky = probe
    ? mix(
        texture(probe, sample.clamp(0.002, 0.998)).level(float(1.34).sub(glass.mul(0.69))).rgb,
        fallback,
        smoothstep(0.4, 0.5, edge.x.max(edge.y)),
      )
    : fallback
  const fresnel = eye.dot(normalWorld).abs().oneMinus().pow(4)
  const brake = uniform(0)
  const seal = smoothstep(0.85, 0.98, local.x.abs().add(local.y.mul(0.3)).sub(0.22)).mul(glass)
  const tint = mix(color, vec3(0.008, 0.011, 0.014), seal)
  const scrape = smoothstep(0.68, 0.91, grime.add(streaks.mul(0.23)))
    .mul(damage)
    .mul(smoothstep(0.67, 0.95, local.x.abs()))
    .mul(colored)
  const worn = mix(tint, vec3(0.19, 0.17, 0.14), scrape)
  paint.colorNode = mix(worn, vec3(0.227, 0.132, 0.069).mul(streaks.add(0.49)), film.mul(0.89))
  const glaze = colored.mul(0.115).add(0.036).add(glass.mul(0.31)).add(fresnel.mul(0.59))
  const heated = smoothstep(0.89, 0.99, local.y.mul(128).cos())
    .mul(glass)
    .mul(smoothstep(1.45, 1.66, local.z))
  paint.roughnessNode = mix(0.43, 0.198, colored).sub(glass.mul(0.32)).add(film.mul(0.43))
  paint.metalnessNode = mix(0.19, 0.53, glass)
  const lights = base.mul(
    brake
      .mul(smoothstep(1, 1.4, local.z))
      .mul(6)
      .add(1.57),
  )
  paint.emissiveNode = mix(
    sky
      .mul(glaze.mul(film.oneMinus()).mul(seal.mul(0.63).oneMinus()).mul(heated.mul(0.22).oneMinus()))
      .mul(reflection.y.mul(0.81).add(0.42).clamp(0.12, 1)),
    lights,
    lamp,
  )
  if (style === 'poly') {
    const enamel = mix(worn, vec3(0.031, 0.415, 0.52), glass)
    paint.colorNode = enamel
    paint.roughnessNode = float(0.63)
    paint.metalnessNode = float(0)
    paint.emissiveNode = mix(enamel.mul(0.19), lights, lamp)
  }
  shell.material = paint
  shell.castShadow = shell.receiveShadow = true
  root.add(shell)
  const wheel = modelMesh(scene, 'Wheel')
  const wheelMat = new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.79 })
  for (let i = 0; i < 4; i++) {
    const mesh = new T.Mesh(wheel.geometry, wheelMat)
    mesh.castShadow = mesh.receiveShadow = true
    root.add(mesh)
  }
  const raceNumber = { apex: '17', strada: '05', bison: '64' }[model]
  const plate = graphic(512, 128, (c) => {
    c.fillStyle = '#ffcc28'
    c.fillRect(0, 0, 512, 128)
    c.fillStyle = '#10191d'
    c.textAlign = 'center'
    c.font = 'bold 105px Arial'
    c.fillText('CR  0' + raceNumber, 256, 101)
    c.lineWidth = 6
    c.strokeStyle = '#392d23'
    c.strokeRect(6, 6, 500, 116)
    for (const x of [23, 489]) {
      c.fillStyle = '#524738'
      c.beginPath()
      c.arc(x, 61, 8, 0, Math.PI * 2)
      c.fill()
    }
  })
  const logo = graphic(1024, 160, (c) => {
    c.font = 'italic 1000 126px Arial'
    c.fillStyle = 'white'
    c.textAlign = 'center'
    c.fillText('WILDLINE', 512, 129)
  })
  const number = graphic(256, 256, (c) => {
    c.fillStyle = '#101721'
    c.fillRect(0, 0, 256, 256)
    c.fillStyle = 'white'
    c.font = 'italic 1000 176px Arial'
    c.fillText(raceNumber, 23, 219)
    c.fillStyle = '#ff5719'
    c.fillRect(0, 0, 256, 51)
    c.fillStyle = 'white'
    c.font = 'bold 31px Arial'
    c.fillText('COPPER RIDGE', 5, 37)
  })
  function decal(
    map: T.Texture,
    w: number,
    h: number,
    x: number,
    y: number,
    z: number,
    rx = 0,
    ry = 0,
  ) {
    const panel = new T.Mesh(
      new T.PlaneGeometry(w, h),
      new T.MeshStandardMaterial({ map, alphaTest: 0.48, roughness: 0.54, metalness: 0.08 }),
    )
    panel.position.set(x, y, z)
    panel.rotation.set(rx, ry, 0)
    panel.receiveShadow = true
    shell.add(panel)
  }
  if (model === 'apex') {
    const badge = graphic(512, 96, (c) => {
      c.fillStyle = '#0b1218'
      c.font = 'bold italic 85px Arial'
      c.textAlign = 'center'
      c.fillText('A P E X', 256, 77)
    })
    decal(badge, 0.52, 0.09, 0, 0.866, 2.121, -0.18)
    decal(plate, 0.491, 0.132, 0, 0.678, 2.154)
    decal(logo, 1.03, 0.15, 0, 1.29, 1.801, -0.81)
    decal(logo, 1.02, 0.15, 0, 1.603, 0.69, -Math.PI / 2)
    for (const s of [-1, 1]) decal(number, 0.545, 0.545, s * 0.979, 0.631, 0, 0, (s * Math.PI) / 2)
  } else {
    const truck = model === 'bison'
    decal(plate, 0.48, 0.12, 0, truck ? 0.917 : 0.734, 2.279)
    for (const s of [-1, 1])
      decal(number, 0.402, 0.402, s * 0.968, truck ? 0.827 : 0.63, 0.059, 0, (s * Math.PI) / 2)
    if (truck) decal(logo, 1.12, 0.104, 0, 1.896, -0.388)
    else decal(logo, 1.19, 0.062, 0, 1.18, 2.145)
  }
  return {
    root,
    mirror,
    update(b: RallyCar) {
      poseCar(root, b)
      brake.value = Number(b.braking)
      damage.value = Math.min(1, b.hits * 0.48)
      mud.value = Math.min(1, b.s / 1320)
    },
  }
}
