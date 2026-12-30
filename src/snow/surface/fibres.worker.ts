import { batting, crystalMap, flockAtlas } from './fibres.ts'

const maps = { batting: batting(), crystalMap: crystalMap(), flockAtlas: flockAtlas() }
globalThis.postMessage(maps, { transfer: Object.values(maps).map((map) => map.buffer) })
