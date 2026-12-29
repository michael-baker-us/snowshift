import type { Surfer } from './physics.ts'

// Two bands of noise. The break is loudest under the lip, the higher
// hiss tracks rail pressure and disappears when the fins leave the water.
export function surfAudio() {
  const ctx = new AudioContext()
  const source = ctx.createBufferSource()
  const noise = ctx.createBuffer(1, ctx.sampleRate * 4, ctx.sampleRate)
  const data = noise.getChannelData(0)
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1
  source.buffer = noise
  source.loop = true
  const band = (frequency: number) => {
    const filter = ctx.createBiquadFilter(),
      volume = ctx.createGain()
    filter.type = 'bandpass'
    filter.frequency.value = frequency
    filter.Q.value = 0.68
    volume.gain.value = 0
    source.connect(filter).connect(volume).connect(ctx.destination)
    return volume.gain
  }
  const wave = band(215),
    rail = band(2300)
  source.start()
  return {
    ctx,
    update(s: Surfer) {
      wave.setTargetAtTime(
        0.25 + (s.inBarrel ? 0.42 : 0.09 * Math.cos(s.time * 2)) + s.fall * 0.38,
        ctx.currentTime,
        0.21,
      )
      const wash = 0.035 + 0.003 * s.v + 0.073 * Math.abs(s.edge) + 0.21 * s.compression
      rail.setTargetAtTime(s.ground ? wash : 0, ctx.currentTime, 0.052)
    },
  }
}
