import { readFile } from 'node:fs/promises'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'

// Load the same self-contained Blender exports in Node tests and offline bakes.
export async function readModel(file: URL) {
  const data = await readFile(file)
  return (await new GLTFLoader().parseAsync(Uint8Array.from(data).buffer, '')).scene
}
