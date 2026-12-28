import * as T from 'three/webgpu'
import { Fishing, pots, port } from './fishing.ts'
import type { Cutter } from './navigation.ts'
import { waveHeight } from './swell.ts'

export function fishingGear(scene: T.Scene, ship: T.Object3D, trip: Fishing) {
  const safety = new T.MeshStandardMaterial({ color: 0xff4f0e, emissive: 0x6b1901 })
  const glow = new T.MeshBasicMaterial({ color: 0xffeb76 })
  const white = new T.MeshStandardMaterial({ color: 0xe1eafa })
  const steel = new T.MeshStandardMaterial({ color: 0x2c434f, metalness: 0.45, roughness: 0.48 })
  const cube = new T.BoxGeometry()
  function block(
    parent: T.Object3D,
    mat: T.Material,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    l: number,
  ) {
    const obj = new T.Mesh(cube, mat)
    obj.position.set(x, y, z)
    obj.scale.set(w, h, l)
    parent.add(obj)
    return obj
  }
  const markers = pots.map((p) => {
    const g = new T.Group()
    scene.add(g)
    g.position.set(p.x, 0, p.z)
    const buoy = new T.Mesh(new T.SphereGeometry(0.82, 18, 12), safety)
    buoy.scale.y = 1.4
    g.add(buoy)
    block(g, white, 0, 1.6, 0, 0.105, 2, 0.105)
    const flag = block(g, safety, 0.48, 2.25, 0, 1, 0.68, 0.06)
    const lamp = block(g, glow, 0, 2.77, 0, 0.28, 0.28, 0.28)
    return { g, lamp, flag }
  })
  // A floating pier and inbound range lights flank the starting berth.
  const pier = new T.Group()
  scene.add(pier)
  pier.position.x = -22
  block(pier, steel, 0, 0.3, 0, 5, 1.25, 32)
  const wood = new T.MeshStandardMaterial({ color: 0x935c38, roughness: 0.87 })
  for (let i = -7; i <= 7; i++) block(pier, wood, 0, 0.98, 2 * i, 5.1, 0.24, 1.95)
  for (const z of [-15, -5, 5, 15]) {
    block(pier, safety, 2.5, 1.42, z, 0.55, 3.6, 0.55)
    block(pier, glow, 2.5, 3.27, z, 0.68, 0.32, 0.68)
  }
  const boom = new T.Group()
  ship.add(boom)
  boom.position.set(2, 1.4, 5.9)
  block(boom, steel, 0, 1.3, 0, 0.44, 3, 0.46)
  block(boom, safety, 1.66, 3.13, 0, 4.3, 0.37, 0.45).rotation.z = 0.3
  const line = block(boom, steel, 3.64, 1.5, 0, 0.06, 4, 0.06)
  const pot = new T.Group()
  boom.add(pot)
  const cage = new T.LineSegments(
    new T.WireframeGeometry(new T.BoxGeometry(1.9, 1.1, 1.9, 6, 4, 6)),
    new T.LineBasicMaterial({ color: 0x1d2c33 }),
  )
  pot.add(cage)
  block(pot, safety, 0, 0.55, 0, 2, 0.09, 2)
  block(pot, steel, 0, -0.55, 0, 2, 0.12, 2)
  const cargo = pots.map((_, i) => {
    const g = pot.clone()
    ship.add(g)
    g.scale.setScalar(0.8)
    g.position.set(
      ((i % 2) - 0.5) * 1.7,
      1.99 + Math.floor(i / 4) * 0.99,
      5.6 + Math.floor((i % 4) / 2) * 1.68,
    )
    return g
  })
  return (b: Cutter) => {
    const target = trip.target(b)
    pier.position.y = waveHeight(-22, 0, b.time, b.swell)
    for (const [i, { g, lamp, flag }] of markers.entries()) {
      cargo[i].visible = i < trip.caught.size
      g.visible = !trip.caught.has(i)
      if (!g.visible) continue
      const { x, z } = pots[i]
      g.position.y = waveHeight(x, z, b.time, b.swell)
      g.rotation.set(0.14 * Math.sin(b.time * 2 + i), -b.heading, 0.12 * Math.sin(b.time + i))
      lamp.visible = target.id === i
      lamp.scale.setScalar(0.42 + 0.22 * Math.sin(5 * b.time))
      flag.material = i === target.id ? glow : safety
    }
    pot.visible = line.visible = trip.lifting >= 0
    if (pot.visible) {
      const y = -3.3 + trip.progress * 5.7
      line.scale.y = 3.7 - y
      line.position.y = (3.7 + y) / 2
      pot.position.set(3.64, y, 0)
    }
  }
}

// Heading-up plot. The outer ring is 90 metres from the cutter.
// Keep the active waypoint on the rim when it falls outside that range.
export function soundPlot(trip: Fishing) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
  svg.id = 'sound-plot'
  svg.setAttribute('viewBox', '-52 -52 104 104')
  svg.setAttribute('aria-label', 'Pot locations relative to the bow')
  svg.innerHTML = `
 <circle r="49" fill="#061623b8" stroke="#cfedf890"/>
 <path d="M0 -49V49M-49 0H49" stroke="#d5eefe44"/>
 <circle r="24" stroke="#d5eefe44" fill="none"/>
 <circle r="7" stroke="#d5eefe88" fill="none"/>
 <path d="M0 -5L3 4L0 3L-3 4Z" fill="white"/>
 <g>${pots.map(() => '<circle r="2.8" fill="#ff6825"/>').join('')}<rect x="-3" y="-3" width="6" height="6" fill="#55dfef"/></g>`
  const markers = [...svg.querySelectorAll<SVGElement>('g>*')]
  document.body.append(svg)
  const waypoints = [...pots, port]
  return (b: Cutter, active: number) => {
    const c = Math.cos(b.heading),
      s = Math.sin(b.heading)
    for (const [i, p] of waypoints.entries()) {
      const dx = p.x - b.x,
        dz = p.z - b.z
      const current = i === active || (trip.full && i === pots.length)
      const range = Math.hypot(dx, dz)
      const dot = markers[i]
      dot.style.display = trip.caught.has(i) || (!current && range > 90) ? 'none' : ''
      if (dot.style.display) continue
      const k = 45 / Math.max(90, range)
      dot.setAttribute(
        'transform',
        'translate(' + (dx * c + dz * s) * k + ' ' + (dz * c - dx * s) * k + ')',
      )
      dot.setAttribute('stroke', current ? '#ffec83' : 'none')
      dot.setAttribute('stroke-width', '2')
    }
  }
}
