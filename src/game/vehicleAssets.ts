import type { Boat, Car } from './vehicles.ts'

// Blender file and root mesh names can differ from the saved vehicle IDs.
// Vite rewrites these URLs for Pages. The offline Garage bake reads them
// directly from disk. Only the selected model is fetched during play.
interface Kit {
  file: URL
  mesh: string
}
export const carKits = {
  apex: { file: new URL('../assets/rally/apex.glb', import.meta.url), mesh: 'Apex' },
  strada: { file: new URL('../assets/strada.glb', import.meta.url), mesh: 'strada' },
  bison: { file: new URL('../assets/bison.glb', import.meta.url), mesh: 'bison' },
} satisfies Record<Car, Kit>
export const boatKits = {
  kestrel: { file: new URL('../assets/cutter.glb', import.meta.url), mesh: 'Kestrel' },
  marlin: { file: new URL('../assets/marlin.glb', import.meta.url), mesh: 'marlin' },
  orca: { file: new URL('../assets/orca.glb', import.meta.url), mesh: 'orca' },
} satisfies Record<Boat, Kit>
export const snowKits = {
  alpine: new URL('../assets/alpine.glb', import.meta.url),
  rider: new URL('../assets/rider.glb', import.meta.url),
  figurine: new URL('../assets/figurine.glb', import.meta.url),
}
export const surfKit = new URL('../assets/surfer.glb', import.meta.url)
