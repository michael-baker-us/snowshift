import type { RallyCar } from './drive.ts'

// Four-cylinder firing order, drivetrain whine and filtered gravel noise.
export function engine() {
  const ctx = new AudioContext()
  const mix = ctx.createGain()
  mix.gain.value = 0.25
  mix.connect(ctx.destination)
  const filter = ctx.createBiquadFilter()
  filter.frequency.value = 590
  filter.connect(mix)
  const rpm = [1, 0.5, 1.987, 3.014, 5.1].map((ratio, i) => {
    const osc = ctx.createOscillator(),
      amp = ctx.createGain()
    osc.type = i === 0 ? 'sawtooth' : 'triangle'
    amp.gain.value = 0.51 / (1 + i * 0.58)
    osc.connect(amp).connect(filter)
    osc.start()
    return { osc, ratio }
  })
  const buf = ctx.createBuffer(1, ctx.sampleRate * 3, ctx.sampleRate)
  const samples = buf.getChannelData(0)
  for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1
  const noise = ctx.createBufferSource(),
    gain = ctx.createGain(),
    air = ctx.createBiquadFilter()
  noise.buffer = buf
  noise.loop = true
  noise.connect(air).connect(gain).connect(mix)
  const rumble = ctx.createBiquadFilter()
  rumble.frequency.value = 130
  const slide = ctx.createGain()
  slide.gain.value = 0
  noise.connect(rumble).connect(slide).connect(mix)
  noise.start()
  gain.gain.value = 0
  return {
    ctx,
    update(b: RallyCar, power: number, danger = 0) {
      const now = ctx.currentTime
      slide.gain.setTargetAtTime(danger * 4.5, now, 0.12)
      for (const { osc, ratio } of rpm) osc.frequency.setTargetAtTime((ratio * b.rpm) / 30, now, 0.044)
      filter.frequency.setTargetAtTime(210 + power * 710 + b.rpm * 0.083, now, 0.08)
      air.frequency.setTargetAtTime(690 + 38 * b.speed + 1600 * b.slip, now, 0.08)
      gain.gain.setTargetAtTime(b.speed * (0.017 + 0.019 * b.slip) + b.impact ** 9 * 1.7, now, 0.03)
    },
  }
}
