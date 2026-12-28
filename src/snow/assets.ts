import { textures as loader } from '../shared/textures.ts'
import { compact } from '../shared/launch.ts'
import reflection from '../assets/mobile/reflection.jpg'
import * as T from 'three/webgpu'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import riderKit from '../assets/rider.glb?url'
import parkKit from '../assets/summit.glb?url'
import models from '../assets/alpine.glb?url'
import vista from '../assets/sky.jpg'
import grain from '../assets/powder.jpg'
import trees from '../assets/trees.webp'
import densityAtlas from '../assets/spindrift.png'
import aggregate from '../assets/aggregate.glb?url'
import rockURL from '../assets/surfaces/rock.jpg'
import normalURL from '../assets/surfaces/rock-normal.jpg'
import timberURL from '../assets/surfaces/timber.jpg'
import barkURL from '../assets/surfaces/bark.jpg'
import furrowURL from '../assets/surfaces/bark-normal.jpg'
// Scanned rock UVs use glTF orientation. Repeating bark and wood grain are
// projected in object coordinates, so the grain follows each moving branch.
async function loadSurfaces() {
  const [rock, rockNormal, timber, bark, barkNormal] = await Promise.all(
    [rockURL, normalURL, timberURL, barkURL, furrowURL].map((url) => loader.loadAsync(url)),
  )
  for (const map of [rock, rockNormal, timber, bark, barkNormal]) {
    map.wrapS = map.wrapT = T.RepeatWrapping
    map.anisotropy = 4
  }
  rock.flipY = rockNormal.flipY = false
  for (const map of [rock, timber, bark]) map.colorSpace = T.SRGBColorSpace
  return { rock, rockNormal, timber, bark, barkNormal }
}

export async function loadAssets(includePark: boolean) {
  const glb = new GLTFLoader()
  const [gltf, peaks, powder, atlas, spindrift, lump, kit, maps, parkModels, reflectionMap] =
    await Promise.all([
      glb.loadAsync(models),
      loader.loadAsync(vista),
      loader.loadAsync(grain),
      loader.loadAsync(trees),
      loader.loadAsync(densityAtlas),
      glb.loadAsync(aggregate),
      glb.loadAsync(riderKit),
      loadSurfaces(),
      includePark ? glb.loadAsync(parkKit) : null,
      compact ? loader.loadAsync(reflection) : null,
    ])
  return { gltf, peaks, powder, atlas, spindrift, lump, kit, maps, parkModels, reflectionMap }
}
