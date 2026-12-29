import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Sled } from '../src/snow/physics/sled.ts'
import { IdleMotion, type IdleMode } from '../src/snow/rider/idleMotion.ts'

function sample(s: Sled, hz: number, mode: IdleMode = 'riding') {
  const idle = new IdleMotion(() => 0.25)
  const frames = []
  for (let i = 0; i < 12 * hz; i++) {
    idle.update(s, 1 / hz, mode)
    frames.push([idle.bend, idle.shift, idle.shoulder, idle.glance])
  }
  return frames
}

test('a resting rider flexes twice, relaxes and then shifts weight instead of repeating', () => {
  const s = new Sled()
  s.setRider('skier')
  s.brake = 1
  for (const hz of [30, 60, 120]) {
    const frames = sample(s, hz)
    const bends = frames.slice(0, hz * 4).map(([bend]) => bend)
    const peaks = bends.filter((x, i) => x > bends[i - 1] && x >= bends[i + 1])
    assert.equal(peaks.length, 2)
    assert.ok(peaks[0] > 0.8 && peaks[1] > 0.4 && peaks[1] < peaks[0])
    assert.ok(frames.slice(4 * hz, 8 * hz).every((frame) => frame.every((x) => x === 0)))
    const shifts = frames.slice(8 * hz).map(([, shift]) => shift)
    assert.ok(Math.min(...shifts) < -0.7 && Math.max(...shifts) > 0.4)
  }
})

test('gestures get smaller in a straight glide and yield to moving brakes, jumps and rails', () => {
  const s = new Sled()
  s.setRider('snowboarder')
  s.v = 17
  const peak = (mode: IdleMode = 'riding') => Math.max(...sample(s, 60, mode).map(([bend]) => bend))
  const standing = peak('summit')
  const glide = peak()
  assert.ok(glide > 0 && glide < standing)
  s.tuck = 1
  assert.ok(peak() < glide)
  assert.equal(peak('off'), 0)
  s.brake = 1
  assert.equal(peak(), 0)
  s.brake = 0
  s.air.preload = 1
  assert.equal(peak(), 0)
  s.air.preload = 0
  s.ground = false
  assert.equal(peak(), 0)
  s.ground = true
  s.rail.weight = 1
  assert.equal(peak(), 0)
})

test('a brief steering input eases out a stretch without resuming it after release', () => {
  const s = new Sled()
  s.setRider('skier')
  const idle = new IdleMotion(() => 0.25)
  const advance = (frames: number) => {
    for (let i = 0; i < frames; i++) idle.update(s, 1 / 60, 'riding')
  }
  advance(141)
  const before = idle.bend
  assert.ok(before > 0.8)
  s.steer = 0.7
  idle.update(s, 0, 'riding')
  assert.equal(idle.bend, before)
  advance(2)
  assert.ok(idle.bend < before && idle.bend > 0.6)
  s.steer = 0
  advance(10)
  assert.equal(idle.bend, 0)
  advance(40)
  assert.equal(idle.bend, 0)
})
