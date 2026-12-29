import { waterCourse, carCourse } from '../shared/courseKinds.ts'
import type { Course } from './career.ts'

// A slowly shifting wind bed. Create the context on the first sound gesture.
export function ambience() {
  const ctx = new AudioContext()
  const buffer = ctx.createBuffer(1, ctx.sampleRate * 5, ctx.sampleRate)
  const samples = buffer.getChannelData(0)
  for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1
  const noise = ctx.createBufferSource()
  noise.buffer = buffer
  noise.loop = true
  const filter = ctx.createBiquadFilter()
  filter.type = 'lowpass'
  filter.frequency.value = 360
  const gain = ctx.createGain()
  gain.gain.value = 0
  noise.connect(filter).connect(gain).connect(ctx.destination)
  const swell = ctx.createOscillator(),
    rise = ctx.createGain()
  swell.frequency.value = 0.14
  rise.gain.value = 105
  swell.connect(rise).connect(filter.frequency)
  swell.start()
  noise.start()
  return {
    ctx,
    tune(id: Course) {
      const sea = waterCourse(id)
      filter.frequency.setTargetAtTime(sea ? 850 : carCourse(id) ? 270 : 500, ctx.currentTime, 0.6)
      gain.gain.setTargetAtTime(sea ? 0.22 : 0.16, ctx.currentTime, 0.45)
    },
  }
}
