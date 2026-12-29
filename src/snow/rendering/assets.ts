import { landscape } from '../atmosphere/landscape.ts'
import type { SnowLevel } from '../terrain/levels.ts'
import { snowKits, rideKits, takeKit } from './kits.ts'
import type { ArtStyle } from '../../shared/art.ts'
import { pineReflection } from '../scenery/polyPine.ts'
import { loadCloudDeck, textureURL, textures as loader } from './textures.ts'
import { compact } from '../../game/launch.ts'
import reflection from '../../assets/mobile/reflection.jpg'
import * as T from 'three/webgpu'
import { MeshoptDecoder } from 'meshoptimizer/decoder'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import grain from '../../assets/powder.jpg'
import densityAtlas from '../../assets/spindrift.png'
import aggregate from '../../assets/aggregate.glb?url'
import rockURL from '../../assets/surfaces/rock.jpg'
import normalURL from '../../assets/surfaces/rock-normal.jpg'
import timberURL from '../../assets/surfaces/timber.jpg'
import barkURL from '../../assets/surfaces/bark.jpg'
import furrowURL from '../../assets/surfaces/bark-normal.jpg'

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

export async function loadAssets(includePark: boolean, style: ArtStyle, level: SnowLevel) {
  const terrain = landscape(level, style)
  const glb = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)
  const miniature = style === 'miniature'
  const poly = style === 'poly'
  const [alpine, rider] = rideKits(compact, miniature)
  const loadKit = async (url: URL) => glb.parseAsync((await takeKit(url)).buffer, '')
  const [
    gltf,
    peaks,
    powder,
    atlas,
    spindrift,
    lump,
    kit,
    maps,
    parkModels,
    reflectionMap,
    cloudDeck,
    village,
  ] = await Promise.all([
    loadKit(alpine),
    loader.loadAsync(terrain.backdrop ? textureURL(terrain.backdrop) : reflection),
    loader.loadAsync(grain),
    terrain.trees ? loader.loadAsync(textureURL(terrain.trees)) : pineReflection(),
    loader.loadAsync(densityAtlas),
    glb.loadAsync(aggregate),
    loadKit(rider),
    style === 'original' ? loadSurfaces() : null,
    includePark ? glb.loadAsync(snowKits.summit.href) : null,
    !poly && (compact || miniature) ? loader.loadAsync(reflection) : null,
    loadCloudDeck(terrain.clouds),
    miniature ? glb.loadAsync(snowKits.miniature.href) : null,
  ])
  if (village) {
    gltf.scene.add(village.scene)
    // Only the first third of the sheet belongs in landscape reflections.
    atlas.userData.treeSpan = 0.346
  }
  return {
    terrain,
    gltf,
    peaks,
    powder,
    atlas,
    spindrift,
    lump,
    kit,
    maps,
    parkModels,
    reflectionMap,
    cloudDeck,
  }
}
