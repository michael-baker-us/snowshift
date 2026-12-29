import { mountain } from './park.ts'
import aurora from '../assets/ranges/aurora.webp'
import cinder from '../assets/ranges/cinder.webp'
import cloudbreak from '../assets/ranges/cloudbreak.webp'
import { snowKits } from './models.ts'
import type { ArtStyle } from '../shared/art.ts'
import { loadCloudDeck, illustrated, textures as loader } from '../shared/textures.ts'
import { compact } from '../shared/launch.ts'
import reflection from '../assets/mobile/reflection.jpg'
import * as T from 'three/webgpu'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import parkKit from '../assets/summit.glb?url'
import diorama from '../assets/miniature.glb?url'
import vista from '../assets/sky.jpg'
import grain from '../assets/powder.jpg'
import trees from '../assets/trees.webp'
import smallTrees from '../assets/mobile/trees.webp'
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

export async function loadAssets(includePark: boolean, style: ArtStyle) {
  const glb = new GLTFLoader()
  const miniature = style === 'miniature'
  const poly = style === 'poly'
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
    glb.loadAsync(snowKits.alpine.href),
    loader.loadAsync(
      // Poly builds the actual skyline from geometry. Only glass and
      // specular reflections still need a small environment map.
      poly
        ? reflection
        : mountain && mountain !== 'pass'
          ? { aurora, cinder, cloudbreak }[mountain]
          : miniature
            ? illustrated('miniature-summits')
            : style === 'painterly' || style === 'pixel'
              ? illustrated('alpine')
              : vista,
    ),
    loader.loadAsync(grain),
    loader.loadAsync(
      poly
        ? smallTrees
        : style === 'original'
          ? trees
          : illustrated(miniature ? 'miniature-village' : style + '-fir'),
    ),
    loader.loadAsync(densityAtlas),
    glb.loadAsync(aggregate),
    glb.loadAsync((miniature ? snowKits.figurine : snowKits.rider).href),
    poly ? null : loadSurfaces(),
    includePark ? glb.loadAsync(parkKit) : null,
    !poly && (compact || miniature) ? loader.loadAsync(reflection) : null,
    loadCloudDeck(style),
    miniature ? glb.loadAsync(diorama) : null,
  ])
  if (village) {
    gltf.scene.add(village.scene)
    // Only the first third of the sheet belongs in landscape reflections.
    atlas.userData.treeSpan = 0.346
  }
  return {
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
