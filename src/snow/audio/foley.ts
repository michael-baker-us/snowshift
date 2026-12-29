import { approach, unit } from '../../shared/math.ts'
import type { Sled } from '../physics/sled.ts'
import type { snowMix } from './audio.ts'

// Stereo placement happens after decoding. One mono buffer, no timers or
// network requests on a turn, touchdown, or switch to another ride.
const clips = {
  glide: [0, 3.75],
  scrape: [3.8, 3.15],
  coast: [7, 1.55],
  drive: [8.6, 1.95],
  sweep: [10.6, 0.75],
  touch: [11.4, 0.55],
  slam: [12, 0.85],
} as const

// A CVT holds the engine near its power band while the track builds
// speed. Coasting, brake drag and unloading over a crest sound different.
export class Powertrain {
  rev = 0
  load = 0
  update(s: Sled, pace: number, dt: number) {
    const gas = s.motor && !s.fallen ? s.throttle : 0
    const drive = s.ground ? gas * (0.92 + 0.08 * s.powder) * (1 - 0.23 * s.ice) : gas * 0.28
    const coast = s.motor && !s.fallen ? pace * (0.5 - 0.28 * s.brake) : 0
    const target = unit(coast + Math.sqrt(gas) * (0.79 - 0.34 * pace + (s.ground ? 0 : 0.14)))
    this.load = approach(this.load, drive, drive > this.load ? 16 : 7, dt)
    this.rev = approach(this.rev, target, target > this.rev ? 10 : 3.8, dt)
  }
}

export function fieldAudio(
  ctx: BaseAudioContext,
  bank: AudioBuffer,
  master: AudioNode,
  pan: AudioNode,
) {
  function loop(name: 'glide' | 'scrape' | 'drive' | 'coast', target: AudioNode, offset = 0) {
    const [start, duration] = clips[name]
    const source = ctx.createBufferSource()
    const gain = ctx.createGain()
    gain.gain.value = 0
    source.buffer = bank
    source.loop = true
    source.loopStart = start
    source.loopEnd = start + duration
    source.connect(gain).connect(target)
    source.start(ctx.currentTime, start + offset)
    return (level: number, speed: number, t: number) => {
      gain.gain.setTargetAtTime(level, t, level ? 0.042 : 0.012)
      source.playbackRate.setTargetAtTime(speed, t, 0.035)
    }
  }
  // The two skis run on different patches. Offset their loops so the
  // tracks stay distinct in headphones and sum cleanly on a phone.
  const first = ctx.createStereoPanner()
  first.connect(pan)
  const second = ctx.createStereoPanner()
  second.pan.value = 0.48
  second.connect(pan)
  const glide = loop('glide', first)
  const other = loop('glide', second, 1.68)
  const scrape = loop('scrape', pan)
  const coast = loop('coast', master)
  const drive = loop('drive', master)

  function strike(name: 'sweep' | 'touch' | 'slam', force: number, pitch: number, t: number) {
    const [offset, duration] = clips[name]
    const source = ctx.createBufferSource()
    source.buffer = bank
    source.playbackRate.value = pitch
    const amp = ctx.createGain()
    amp.gain.value = force
    source.connect(amp).connect(pan)
    // Duration is in source seconds. Do not bleed into the next region.
    source.start(t, offset, duration)
  }
  function update(s: Sled, m: ReturnType<typeof snowMix>, motor: Powertrain, t: number) {
    const speed = 0.66 + m.pace * 0.51 - 0.09 * m.brush
    const contact = (1 - s.ice * 0.75) * (s.motor ? 0.41 : 1)
    const level = (m.base * 4.7 + m.powder * 0.54 + m.brush * (s.board ? 0.096 : 0.078)) * contact
    const balance = (s.runners[0].load - s.runners[1].load) * 0.23
    first.pan.setTargetAtTime(s.skiing ? -0.48 : 0, t, 0.04)
    glide(level * (s.skiing ? 0.73 + balance : 1), speed * (s.skiing ? 1.15 : 0.84), t)
    other(s.skiing ? level * (0.73 - balance) : 0, speed * 1.09, t)
    scrape(m.edge * (s.skiing ? 1.68 : 1.44), speed + 0.19 * s.ice + (s.skiing ? 0.17 : -0.13), t)
    const { rev, load } = motor
    coast(s.motor ? (0.24 + rev * 0.18) * (1 - load * 0.87) : 0, 0.34 + rev * 0.61, t)
    drive(s.motor ? load * (0.45 + rev * 0.29) : 0, 0.44 + rev * 0.69, t)
  }
  return { update, strike }
}

export async function loadFoley(ctx: BaseAudioContext) {
  const res = await fetch(new URL('../../assets/foley.flac', import.meta.url))
  if (!res.ok) throw Error('Audio bank unavailable')
  return ctx.decodeAudioData(await res.arrayBuffer())
}
