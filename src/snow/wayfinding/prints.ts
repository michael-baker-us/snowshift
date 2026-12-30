import { timberFace, fastener } from './finish.ts'
import { arrow } from './arrow.ts'
import { routeKeys as lanes, type Lane } from './routeKeys.ts'
import * as T from 'three/webgpu'
import { courses } from '../terrain/levels.ts'
import { timing, type TrialId } from './trialPlan.ts'

// A single print sheet per mountain. Trim inwards at sampling time to
// keep the stitched hems from bleeding into adjacent panels in the mips.
export type Rect = [x: number, y: number, w: number, h: number]
export const size = 1024
export const ink = '#253742'
export const white = '#f4f2df'
export const banner = (i: number): Rect => [0, i * 128, size, 128]
export const fork = (lane: Lane): Rect => [
  (lane === 'west' || lane === 'high' ? 0 : lane === 'chute' ? 2 : 1) * 336,
  512,
  336,
  96,
]
export const number = (i: number): Rect => [i * 128, 608, 128, 112]
export const sail: Rect = [440, 720, 244, 112]
export const turn = (side: number): Rect => [side < 0 ? 112 : 272, 720, 160, 112]
export const blade = (lane: Lane): Rect => [
  112 + (['west', 'east', 'high', 'gully'] as Lane[]).indexOf(lane) * 144,
  832,
  144,
  160,
]
export const blank: Rect = [848, 848, 160, 160]

function printSheet(id: TrialId) {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = size
  const g = canvas.getContext('2d')!
  const crown = id === 'crown'
  const accent = crown ? '#e5bc6b' : '#95c7d3'
  function fill(color: string, x: number, y: number, w: number, h: number) {
    g.fillStyle = color
    g.fillRect(x, y, w, h)
  }
  function polygon(color: string, ...xy: number[]) {
    g.beginPath()
    for (let i = 0; i < xy.length; i += 2) g.lineTo(xy[i], xy[i + 1])
    g.closePath()
    g.fillStyle = color
    g.fill()
  }
  function label(text: string, x: number, y: number, px: number, width: number, color = white) {
    g.fillStyle = color
    g.font = 'italic 900 ' + px + 'px Barlow, sans-serif'
    g.textBaseline = 'middle'
    g.textAlign = 'center'
    g.fillText(text.toUpperCase(), x, y, width)
  }
  function panel(rect: Rect, base: string, draw: () => void, woven = true) {
    const [x, y, w, h] = rect
    g.save()
    g.translate(x, y)
    g.beginPath()
    g.rect(0, 0, w, h)
    g.clip()
    fill(base, 0, 0, w, h)
    draw()
    if (!woven) {
      g.restore()
      return
    }
    for (let j = 1; j < h; j += 3) {
      fill('#17202a18', 0, j, w, 1)
      fill('#fff6e41a', 0, j + 1, w, 1)
    }
    g.lineWidth = 1.5
    g.setLineDash([4, 3])
    g.strokeStyle = 'rgba(255,255,255,0.55)'
    g.strokeRect(7, 7, w - 14, h - 14)
    g.restore()
  }
  // The notch in the crown and the split glacial prism repeat on the
  // start gantry and the foot of each jump sail.
  function crest(x: number, y: number, color: string) {
    g.save()
    g.translate(x, y)
    if (crown) {
      polygon(color, -38, -18, -17, -4, 0, -30, 17, -4, 38, -18, 28, 17, -28, 17)
      fill(color, -26, 22, 52, 5)
    } else {
      polygon(color, -39, 24, -4, -28, 9, -8, -14, 24)
      polygon(color, -5, 24, 15, -4, 38, 24)
    }
    g.restore()
  }
  timing[id].forEach((_, i, all) =>
    panel(banner(i), ink, () => {
      const finish = i === all.length - 1
      const title = finish ? 'Finish' : i ? 'Split 0' + i : 'Start'
      fill(crown ? '#29413e' : '#25455d', 0, 0, size, 128)
      for (const side of [-1, 1]) {
        g.save()
        if (side === 1) {
          g.translate(size, 0)
          g.scale(-1, 1)
        }
        if (finish) {
          for (let a = 0; a < 6; a++)
            for (let b = 0; b < 4; b++) fill((a + b) % 2 ? white : ink, a * 32, b * 32, 32, 32)
        } else {
          // Faint mountain ridgeline woven into each end of the banner.
          polygon('#ffffff19', 0, 115, 84, 45, 123, 72, 167, 33, 212, 80, 279, 46, 370, 125, 0, 125)
          crest(134, 63, accent)
        }
        for (const x of [15, 343]) for (const y of [16, 112]) fastener(g, x, y)
        g.restore()
      }
      fill(accent, 0, 121, size, 4)
      label(courses[id].name, 512, 26, 23, 310, accent)
      label(title, 510, 79, 89, 324)
    }),
  )
  for (const lane of (crown ? ['high', 'gully'] : ['west', 'east', 'chute']) as Lane[]) {
    panel(
      fork(lane),
      lanes[lane].dye,
      () => {
        const dir = lane === 'chute' ? 0 : lane === 'high' || lane === 'west' ? -1 : 1
        timberFace(g, 336, 96)
        fill(lanes[lane].dye, dir > 0 ? 257 : 0, 4, 79, 86)
        g.strokeStyle = white
        arrow(g, dir > 0 ? 294 : 42, 48, dir)
        label(lanes[lane].name, dir > 0 ? 129 : 207, 48, 43, 222)
        for (const v of [12, 82]) fastener(g, dir > 0 ? 16 : 320, v)
      },
      false,
    )
  }
  for (let i = 0; i < 8; i++)
    panel(number(i), lanes.jump.dye, () => {
      label('0' + (i + 1), 64, 55, 82, 94, ink)
      fill(white, 0, 95, 128, 5)
    })
  panel(sail, lanes.jump.dye, () => {
    fill(white, 0, 13, 244, 5)
    fill(white, 0, 94, 244, 5)
    for (const x of [55, 101]) polygon(ink, x - 19, 56, x, 26, x + 19, 56, x, 86)
  })
  for (const side of [-1, 1])
    panel(turn(side), crown ? '#284b52' : '#324555', () => {
      if (side < 0) {
        g.translate(160, 0)
        g.scale(-1, 1)
      }
      for (const x of [23, 78])
        polygon(white, x, 15, x + 24, 15, x + 59, 56, x + 24, 97, x, 97, x + 34, 56)
    })
  for (const lane of ['west', 'east', 'high', 'gully'] as const)
    panel(blade(lane), lanes[lane].dye, () => {
      g.translate(2, 9)
      g.scale(0.67, 1)
      fill(white, 0, 132, 214, 6)
      if (lane === 'gully') {
        for (const y of [39, 75])
          polygon(white, 13, y, 72, y + 22, 131, y, 131, y + 20, 72, y + 42, 13, y + 20)
      } else if (lane === 'high') crest(72, 64, white)
      else {
        // Use one or two ridge peaks. An outward arrow here would
        // contradict the return chevron as the bypass comes back in.
        for (const x of lane === 'west' ? [72] : [47, 95])
          polygon(white, x - 43, 95, x, 28, x + 43, 95, x + 20, 95, x, 63, x - 20, 95)
      }
    })
  fill('#fff', ...blank)
  const map = new T.CanvasTexture(canvas)
  map.colorSpace = T.SRGBColorSpace
  map.anisotropy = 4
  return map
}

const sheets = new Map<TrialId, T.CanvasTexture>()
export function prints(id: TrialId) {
  const sheet = sheets.get(id) ?? printSheet(id)
  sheets.set(id, sheet)
  return sheet
}
