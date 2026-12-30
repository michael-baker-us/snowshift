import * as T from 'three/webgpu'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

// The deck sits below the basket even on a rising approach. Repeat short
// braced sections beneath it so a deep hollow never stretches the details.
export const deck = 6.3
export const deckHalfWidth = 3.63
export const deckInset = 1
export const deckThickness = 0.48
export const trussHeight = 5
export const pierX = 2.25
export const pierZ = 2.95

// Bake once per mountain. Each live style attaches its own instance data.
let kit: ReturnType<typeof buildKit> | undefined
export function terminalKit() {
  const { housing, trestle } = (kit ??= buildKit())
  return { housing: housing.clone(), trestle: trestle.clone() }
}

// The two meshes share the Blender kit's surface tags and material.
function buildKit() {
  const wood = 1,
    snow = 2,
    metal = 3,
    glass = 4,
    lamp = 5,
    paint = 6
  const navy = 0x203246,
    steel = 0x53677b,
    red = 0xbd301d,
    trim = 0xe4eef5
  const parts: T.BufferGeometry[] = []
  function panel(
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    depth: number,
    tint: number,
    surface = metal,
    tilt = 0,
    pitch = 0,
  ) {
    const box = new T.BoxGeometry(w, h, depth)
    box.rotateZ(tilt).rotateX(pitch).translate(x, y, z)
    const { uv } = box.attributes
    const color = new T.Color(tint)
    const colors = new T.BufferAttribute(new Float32Array(uv.count * 3), 3)
    for (let i = 0; i < uv.count; i++) {
      uv.setXY(i, surface, 0.5)
      colors.setXYZ(i, color.r, color.g, color.b)
    }
    box.setAttribute('color', colors)
    parts.push(box)
  }

  // The cable enters from local -X. The roller housing surrounds both
  // wire ends and the dark return bay hides the cabins as they wrap.
  panel(0.5, 0, 0, 2.1, 0.94, 5.9, navy)
  panel(-deckInset, -deck, 0, 2 * deckHalfWidth, deckThickness, 8.34, steel)
  panel(2.28, -2.73, 0, 0.36, 6.96, 8, navy)
  panel(-1, 0.67, 0, 7.45, 0.56, 8.32, red, paint)
  panel(-1, 1.01, 0, 7.64, 0.15, 8.45, trim)
  panel(-1, 1.35, 0, 7.7, 0.56, 5.15, navy)
  for (const side of [-1, 1]) {
    // Pitched roof, snow lip and an illuminated intake on each lane.
    panel(-1, 1.53, side * 2.29, 8.6, 0.32, 4.91, 0x482e26, wood, 0, side * 0.24)
    panel(-1, 1.79, side * 2.29, 8.75, 0.27, 4.99, trim, snow, 0, side * 0.24)
    panel(-4.77, 0.69, side * 2, 0.14, 0.18, 1.75, 0xffdaa1, lamp)
    // Glazing leans out under the eaves. Timber fins frame the windows.
    panel(-1, -2.61, side * 3.96, 6.85, 6.24, 0.18, navy)
    panel(-1, -2.08, side * 4.28, 6.76, 4.46, 0.14, 0x4d768a, glass, 0, side * 0.09)
    for (let i = -3; i <= 3; i++)
      panel(-1 + i * 1.115, -2.06, side * 4.39, 0.14, 4.68, 0.18, 0x965c35, wood, 0, side * 0.09)
    panel(-1, 0.24, side * 4.32, 7.23, 0.26, 0.78, steel)
    panel(-1, -5.24, side * 4, 6.98, 1.89, 0.44, 0x7c422a, wood)
    panel(-1, -4.43, side * 4.25, 7.22, 0.19, 0.52, trim, snow)
    panel(-1, -5.98, side * 4.21, 7.14, 0.28, 0.14, red, paint)
    for (const x of [-3.88, 1.88])
      panel(x, -2.96, side * 4.56, 0.21, 5.43, 0.21, steel, metal, 0, side * 0.082)
  }
  const housing = mergeGeometries(parts)
  parts.length = 0

  // Local origin is the underside of the return bay. Legs and diagonal
  // braces meet at the same corners on successive sections.
  const half = trussHeight / 2
  for (const side of [-1, 1]) {
    const x = side * pierX,
      z = side * pierZ
    panel(0, 0, z, pierX * 2, 0.3, 0.26, navy)
    panel(x, 0, 0, 0.26, 0.3, pierZ * 2, navy)
    for (const sign of [-1, 1]) {
      panel(x, -half, sign * pierZ, 0.42, trussHeight, 0.42, steel)
      panel(
        0,
        -half,
        z,
        2 * Math.hypot(pierX, half),
        0.18,
        0.16,
        steel,
        metal,
        sign * Math.atan2(half, pierX),
      )
      panel(
        x,
        -half,
        0,
        0.16,
        0.18,
        2 * Math.hypot(pierZ, half),
        steel,
        metal,
        0,
        sign * Math.atan2(half, pierZ),
      )
    }
  }
  return { housing, trestle: mergeGeometries(parts) }
}
