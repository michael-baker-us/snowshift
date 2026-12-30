import { el } from '../../shared/dom.ts'
import type { GameInput } from '../types.ts'

function section(title: string, rows: (string | false)[]) {
  return `<h3>${title}</h3><dl>${rows.filter(Boolean).join('')}</dl>`
}

// Build only the guide for the current run, when requested.
export function bindControlGuide(input: Pick<GameInput, 'level' | 'rider'>) {
  const guide = el<HTMLDetailsElement>('#ride-guide')
  guide.ontoggle = () => {
    el('#pause-content').scrollTop = 0
    if (!guide.open) return
    const mode = document.body.dataset.controls
    const swipe = mode === 'swipes'
    const steer = swipe ? 'Swipe' : 'Drag'
    const motor = input.rider === 'snowmobile'
    function move(action: string, keys: string, touch: string) {
      return `<div><dt>${action}</dt><dd>${mode ? touch : keys}</dd></div>`
    }
    const sideways = '<kbd>←</kbd><kbd>→</kbd>'
    const vertical = '<kbd>↑</kbd><kbd>↓</kbd>'
    const spin = move('Spin', 'Hold ' + sideways, steer + ' sideways and hold')
    const stance = move('Switch stance', '<kbd>Z</kbd>', 'Double-tap')
    const snow = section('On snow', [
      move('Steer', sideways + ' or <kbd>A</kbd><kbd>D</kbd>', steer + ' left or right'),
      move(motor ? 'Accelerate' : 'Tuck', '<kbd>↑</kbd> or <kbd>W</kbd>', steer + ' up'),
      move('Brake', '<kbd>↓</kbd> or <kbd>Space</kbd>', steer + ' down'),
      move('Slide to stop', 'Steer while braking', steer + ' diagonally down'),
      move(motor ? 'Drift' : 'Slash', 'Turn with <kbd>Shift</kbd>', steer + ' sideways, then down'),
      move('Point downhill', '<kbd>X</kbd>', 'Tap'),
      !motor && stance,
      move('Jump', 'Hold and release <kbd>J</kbd>', 'Hold still, then swipe up'),
      move('Get back up', '<kbd>J</kbd>', 'Tap after a fall'),
    ])
    const rails =
      input.level === 'park' && !motor
        ? section('Rails and boxes', [
            spin,
            stance,
            move('Jump off', 'Steer and release <kbd>J</kbd>', 'Hold, then swipe diagonally up'),
          ])
        : ''
    const air = section('In the air', [
      spin,
      move('Flip', 'Hold ' + vertical, steer + ' up or down and hold'),
      move('Slow a spin', 'Release or steer back', 'Release or pull back'),
      !motor &&
        move('Grab', 'Hold <kbd>Shift</kbd>', swipe ? 'Hold still or add a thumb' : 'Hold still'),
      !motor && move('Change landing', '<kbd>Z</kbd>', 'Tap once'),
    ])
    const shortcuts = mode
      ? ''
      : section(
          'During a run',
          [
            ['Camera', 'C'],
            ['Weather', '1'],
            ['Time of day', '2'],
            ['Art style', '3'],
            ['Rider', '4'],
            ['Sound', 'M'],
            ['Restart', 'R'],
            ['Pause', 'Esc'],
          ].map(([action, key]) => move(action, `<kbd>${key}</kbd>`, '')),
        )
    el('#guide-moves').innerHTML = `<div>${snow}${rails}</div><div>${air}${shortcuts}</div>`
  }
}
