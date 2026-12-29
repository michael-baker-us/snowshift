import { test } from 'node:test'
import assert from 'node:assert/strict'
import { loadProfile, newProfile, order, saveProfile } from '../src/game/career.ts'

test('import the original progress once and keep only local course records', () => {
  const key = 'wildline.profile.v1'
  const legacy = newProfile()
  legacy.xp = 950
  legacy.credits = 110
  const event = order[0] + '.sprint'
  legacy.records[event] = { medal: 2, top: [72] }
  legacy.records['retired.sprint'] = { medal: 3, top: [65] }
  const stored = new Map([[key, JSON.stringify(legacy)]])
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      getItem: (key: string) => stored.get(key) ?? null,
      setItem: (key: string, data: string) => stored.set(key, data),
    },
  })
  try {
    const local = loadProfile()
    assert.deepEqual(local, { ...legacy, records: { [event]: legacy.records[event] } })
    assert.equal(stored.size, 2)
    local.xp += 50
    assert.ok(saveProfile(local))
    assert.equal(stored.get(key), JSON.stringify(legacy))
    stored.delete(key)
    assert.deepEqual(loadProfile(), local)
  } finally {
    if (previous) Object.defineProperty(globalThis, 'localStorage', previous)
    else Reflect.deleteProperty(globalThis, 'localStorage')
  }
})
