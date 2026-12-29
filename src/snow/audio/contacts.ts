import { random } from '../../shared/math.ts'
import type { Impact, Prop } from '../types.ts'

// Each transient starts with the contact, followed by a less regular
// shower of grains. Short damped resonances give the gear and obstacles
// a material, without network requests or timers on the render thread.
const contacts = {
  snow: [0.32, 129, 0.12, 1190, 0.52],
  body: [0.54, 88, 0.21, 620, 0.93],
  rock: [0.22, 236, 0.075, 4150, 0.69],
  timber: [0.44, 148, 0.2, 1340, 0.62],
  snap: [0.18, 487, 0.07, 5300, 0.66],
  needles: [0.62, 511, 0.03, 3620, 0.31],
  release: [0.14, 296, 0.04, 3200, 0.31],
  pole: [0.096, 528, 0.048, 3940, 0.34],
  grab: [0.13, 215, 0.061, 1380, 0.42],
  metal: [0.34, 796, 0.21, 4440, 0.53],
} as const

export type ContactSound = keyof typeof contacts

export function contactSound(p: Prop | null, kind?: Parameters<Impact>[2]): ContactSound {
  if (kind === 'brush') return 'needles'
  if (kind === 'tumble') return 'body'
  if (!p) return 'snow'
  if (p.type === 'Flag' || p.type === 'Fence') return 'snap'
  return p.type === 'Rock' ? 'rock' : 'timber'
}

export function contactBuffer(ctx: BaseAudioContext, name: ContactSound) {
  const [duration, resonance, ring, cutoff, gain] = contacts[name]
  const rate = ctx.sampleRate
  const buffer = ctx.createBuffer(1, Math.ceil(duration * rate), rate)
  const data = buffer.getChannelData(0)
  const rand = random(71 + resonance)
  const soft = name === 'snow' || name === 'body'
  const debris = name === 'needles' || name === 'snap'
  const coefficient = 1 - Math.exp((-2 * Math.PI * cutoff) / rate)
  let low = 0,
    phase = 0,
    grain = 0
  for (let i = 0; i < data.length; i++) {
    const t = i / rate
    const u = t / duration
    const attack = Math.min(1, t / (name === 'needles' ? 0.064 : soft ? 0.009 : 0.002))
    const tail = attack * (1 - u) ** 2
    if (rand() < 120 / rate) grain = rand()
    low += (2 * rand() - 1 - low) * coefficient
    phase += ((2 * Math.PI * resonance) / rate) * (1 + (soft ? 0.9 : 0.08) * Math.exp(-50 * t))
    const knock = Math.sin(phase) + 0.39 * Math.sin(phase * 2.79) + 0.19 * Math.sin(phase * 4.27)
    const crunch = low * (0.17 + grain + (name === 'timber' ? 0.35 : 0.8) * Math.exp(-38 * t))
    data[i] =
      gain * tail * (0.52 * crunch + (debris ? 0.045 : 0.55) * knock * Math.exp((-3 * t) / ring))
  }
  return buffer
}
