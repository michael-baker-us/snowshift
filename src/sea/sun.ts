import { Vector3 } from 'three/webgpu'
import { mix, smooth } from '../shared/math.ts'

// A low Atlantic arc with late afternoon light down the channel. Switch the
// shadow camera to the moon only when both disks are below the horizon.
export function seaLight(hour: number, direction = new Vector3()) {
  const t = hour - 12
  const distance = Math.abs(t)
  const day = Math.max(0, 1 - distance / 10)
  const night = smooth((distance - 6.92) / 1.63)
  const handoff = smooth((distance - 6.55) / 0.85)
  const solarHeight = 0.57 * Math.cos((t * Math.PI) / 12)
  const lunarHeight = 0.21 * Math.cos(((12 - distance) * Math.PI) / 8)
  const elevation = mix(solarHeight, lunarHeight, handoff)
  const solarBearing = 1.07 - t * 0.252
  const lunarBearing = 0.045 + (Math.sign(t) * 12 - t) * 0.29
  const bearing = mix(solarBearing, lunarBearing, handoff)
  direction.set(Math.sin(bearing), elevation, -Math.cos(bearing)).normalize()
  return { day, night, direction, visibility: smooth((elevation + 0.044) / 0.075) }
}
