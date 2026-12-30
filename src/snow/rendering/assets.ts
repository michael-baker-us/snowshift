import { prepareFibres } from '../surface/batting.ts'
import { landscape } from '../atmosphere/landscape.ts'
import type { SnowLevel } from '../terrain/levels.ts'
import { snowKits, rideKits, takeKit } from './kits.ts'
import type { ArtStyle } from '../../shared/art.ts'
import { pineReflection } from '../scenery/polyPine.ts'
import { loadCloudDeck, loadTexture, textureURL } from './textures.ts'
import { compact, mobile } from '../../game/launch.ts'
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
async function loadSurfaces(bitmap: boolean) {
  const [rock, rockNormal, timber, bark, barkNormal] = await Promise.all(
    [rockURL, normalURL, timberURL, barkURL, furrowURL].map((url) => loadTexture(url, bitmap)),
  )
  for (const map of [rock, rockNormal, timber, bark, barkNormal]) {
    map.wrapS = map.wrapT = T.RepeatWrapping
    map.anisotropy = 4
  }
  rock.flipY = rockNormal.flipY = false
  for (const map of [rock, timber, bark]) map.colorSpace = T.SRGBColorSpace
  return { rock, rockNormal, timber, bark, barkNormal }
}

// Per mountain. Keep the decoded source meshes, never a renderer, scene or
// style-specific panorama. The rig adds skin weights and the forest adds
// instance attributes, so each scene needs its own attribute dictionary.
export function mountainAssets(includePark: boolean, level: SnowLevel) {
  const glb = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)
  const models = new Map<string, Promise<T.Group>>()
  async function model(url: URL | string) {
    const key = String(url)
    let source = models.get(key)
    if (!source) {
      const file =
        typeof url === 'string'
          ? glb.loadAsync(url)
          : takeKit(url).then((data) => glb.parseAsync(data.buffer, ''))
      source = file.then((asset) => asset.scene)
      models.set(key, source)
      source.catch(() => models.delete(key))
    }
    const scene = (await source).clone()
    scene.traverse((part) => {
      if (!(part instanceof T.Mesh)) return
      const base = part.geometry
      const geometry = new T.BufferGeometry()
      geometry.setIndex(base.index)
      geometry.attributes = { ...base.attributes }
      geometry.groups = base.groups.slice()
      part.geometry = geometry
    })
    return scene
  }
  // The mobile views share a renderer and identical samplers.
  let environment: Promise<T.Texture> | undefined
  function reflections() {
    if (!mobile) return loadTexture(reflection)
    return (environment ??= loadTexture(reflection).catch((error) => {
      environment = undefined
      throw error
    }))
  }
  const powder = loadTexture(grain)
  const spindrift = loadTexture(densityAtlas)
  return async function load(style: ArtStyle, bitmap = false) {
    const terrain = landscape(level, style)
    const miniature = style === 'miniature'
    const poly = style === 'poly'
    const [alpine, rider] = rideKits(compact, miniature)
    const [
      gltf,
      peaks,
      atlas,
      lump,
      kit,
      maps,
      parkModels,
      reflectionMap,
      cloudDeck,
      village,
      grainMap,
      driftMap,
    ] = await Promise.all([
      model(alpine),
      loadTexture(terrain.backdrop ? textureURL(terrain.backdrop) : reflection, bitmap),
      terrain.trees ? loadTexture(textureURL(terrain.trees), bitmap) : pineReflection(),
      model(aggregate),
      model(rider),
      style === 'original' ? loadSurfaces(bitmap) : null,
      includePark ? model(snowKits.summit.href) : null,
      !poly && (compact || miniature) ? reflections() : null,
      loadCloudDeck(terrain.clouds, bitmap),
      miniature ? model(snowKits.miniature.href) : null,
      powder,
      spindrift,
      mobile && miniature ? prepareFibres() : null,
    ])
    if (village) {
      gltf.add(village)
      // Only the first third of the sheet belongs in landscape reflections.
      atlas.userData.treeSpan = 0.346
    }
    return {
      terrain,
      gltf,
      peaks,
      powder: mobile ? grainMap : grainMap.clone(),
      atlas,
      spindrift: mobile ? driftMap : driftMap.clone(),
      lump,
      kit,
      maps,
      parkModels,
      reflectionMap,
      cloudDeck,
    }
  }
}

export type Assets = Awaited<ReturnType<ReturnType<typeof mountainAssets>>>
