import { type AirBody, flick, trickKeys } from '../snow/aerial.ts'
import { RideControls, swipeRide, type RideInput, type Stick } from '../snow/controls.ts'
import type { TouchControls } from './touch.ts'
import { el, onInterrupt } from '../shared/dom.ts'

// Shared gestures and keyboard timing for skis, snowboard, snowmobile and surfboard.
export function bindRide(
  input: RideInput,
  touch: TouchControls,
  preferences: { sensitivity: number },
  state: () => string,
  start: () => void,
  restart: () => void,
  settings: () => void,
) {
  const dialog = el<HTMLDialogElement>('dialog')
  const canvas = el<HTMLCanvasElement>('#game')
  const keys = new Set<string>()
  const controls = new RideControls()
  const stick = el('#stick')
  const speedStick = el('#speedStick')
  let jumpTouch: {
    start: number
    id: number
    x: number
    y: number
    inAir: boolean
    sent?: boolean
  } | null = null
  function reset() {
    controls.reset()
    touch.reset()
    jumpTouch = null
    input.jumpHeld = false
    input.jump = false
    input.trick = null
    stick.style.display = speedStick.style.display = 'none'
    keys.clear()
    input.turn = input.tuck = input.throttle = 0
    input.straighten = false
    input.brake = 0
  }
  window.addEventListener('keydown', (e) => {
    if (
      state() === 'loading' ||
      state() === 'paused' ||
      dialog.open ||
      e.metaKey ||
      e.altKey ||
      e.ctrlKey
    )
      return
    if (e.target instanceof HTMLButtonElement && ['Enter', 'Space'].includes(e.code)) return
    if (e.repeat) return
    keys.add(e.code)
    if (state() === 'running') {
      controls.keyDown(e.code)
      if (e.code === 'KeyJ') input.jumpHeld = true
      const trick = trickKeys[e.code]
      if (trick) input.trick = trick
    }
    if (e.code === 'KeyC') el('#camera').click()
    if (e.code === 'KeyM') el('#audio').click()
    if (e.code === 'KeyR') restart()
    if (state() === 'ready' && ['Space', 'Enter', 'ArrowUp', 'KeyW'].includes(e.code)) {
      e.preventDefault()
      start()
      // Starting clears the old controls. Keep a held forward key for the drop.
      if (e.code === 'ArrowUp' || e.code === 'KeyW') keys.add(e.code)
    } else if (state() === 'running' && ['Escape', 'KeyP'].includes(e.code)) {
      e.preventDefault()
      settings()
    }
  })
  window.addEventListener('keyup', (e) => {
    if (e.code === 'KeyJ' && keys.has(e.code) && state() === 'running') {
      input.jumpHeld = false
      input.jump = true
    }
    keys.delete(e.code)
  })
  onInterrupt(() => {
    if (state() === 'running') settings()
  })
  const jumpButton = el('#jump')
  jumpButton.onpointerdown = (e) => {
    if (state() !== 'running' || jumpTouch || e.button !== 0) return
    e.preventDefault()
    jumpButton.setPointerCapture(e.pointerId)
    const inAir = jumpButton.dataset.airborne === 'true'
    jumpTouch = { start: performance.now(), id: e.pointerId, x: e.clientX, y: e.clientY, inAir }
    input.jumpHeld = true
  }
  jumpButton.onpointermove = (e) => {
    if (jumpTouch?.id !== e.pointerId || jumpTouch.sent) return
    const move = flick(e.clientX - jumpTouch.x, e.clientY - jumpTouch.y)
    if (move) {
      input.trick = move
      if (!jumpTouch.inAir) {
        input.jumpHeld = false
        input.jump = true
      }
      jumpTouch.sent = true
    }
  }
  jumpButton.onpointerup = (e) => {
    if (jumpTouch?.id !== e.pointerId) return
    const move = flick(e.clientX - jumpTouch.x, e.clientY - jumpTouch.y)
    if (!jumpTouch.sent && (move || (jumpTouch.inAir && performance.now() - jumpTouch.start < 180)))
      input.trick = move ?? 'back'
    if (!jumpTouch.inAir && !jumpTouch.sent) input.jump = true
    input.jumpHeld = false
    jumpTouch = null
  }
  jumpButton.onlostpointercapture = jumpButton.onpointercancel = (e) => {
    if (jumpTouch?.id === e.pointerId) {
      input.jumpHeld = false
      jumpTouch = null
    }
  }
  jumpButton.oncontextmenu = (e) => e.preventDefault()
  jumpButton.onclick = (e) => {
    if (e.detail !== 0 || state() !== 'running' || ('pointerType' in e && e.pointerType)) return
    if (jumpButton.dataset.airborne === 'true') input.trick = 'back'
    else input.jump = true
  }
  function drawStick(el: HTMLElement, point: Stick | null) {
    el.style.display = point ? 'block' : 'none'
    if (!point) return
    const steeringOnly = point === controls.stick && !!controls.speed
    const verticalOnly = point === controls.speed
    const rx = verticalOnly ? 0 : Math.min(64, point.rangeX)
    const ry = steeringOnly ? 0 : Math.min(56, point.rangeY)
    el.style.transform = `translate3d(${point.x}px, ${point.y}px, 0) translate(-50%, -50%)`
    el.classList.toggle('split', steeringOnly || verticalOnly)
    el.style.width = 2 * rx + 38 + 'px'
    el.style.height = 2 * ry + 38 + 'px'
    const radius = Math.max(1, Math.hypot(point.turn, point.drive))
    const x = (point.turn * rx) / radius
    const y = (-point.drive * ry) / radius
    el.style.setProperty('--length', Math.hypot(x, y) + 'px')
    el.style.setProperty('--angle', Math.atan2(y, x) + 'rad')
    el.style.setProperty('--pressure', point.drive < 0 ? '#ff622c' : '#fff')
    const thumb = el.firstElementChild as HTMLElement
    thumb.style.transform = `translate3d(${x}px, ${y}px, 0)`
  }
  touch.onGesture = (cue, tricks) => {
    if (!tricks && input.level !== 'glacier' && input.level !== 'surf') {
      if (cue === 'center') controls.pointDownhill(true)
      else if (cue === 'left' || cue === 'right') controls.pointDownhill(false)
    }
    if (tricks && cue !== 'center')
      input.trick = cue === 'up' ? 'front' : cue === 'down' ? 'back' : cue
  }
  canvas.onpointerdown = (e) => {
    if (state() !== 'running' || (controls.stick && controls.speed) || e.button !== 0) return
    if (input.jump && input.level !== 'glacier') touch.tricks = true
    if (touch.press(e, preferences.sensitivity)) return
    canvas.setPointerCapture(e.pointerId)
    controls.press(
      e.pointerId,
      e.clientX,
      e.clientY,
      innerWidth,
      innerHeight,
      preferences.sensitivity,
    )
    drawStick(stick, controls.stick)
    drawStick(speedStick, controls.speed)
  }
  canvas.onpointermove = (e) => {
    const point = controls.move(e.pointerId, e.clientX, e.clientY)
    if (point) drawStick(point === controls.stick ? stick : speedStick, point)
  }
  canvas.onlostpointercapture =
    canvas.onpointerup =
    canvas.onpointercancel =
      (e) => {
        controls.release(e.pointerId, e.type !== 'pointerup')
        drawStick(stick, controls.stick)
        drawStick(speedStick, controls.speed)
      }
  canvas.oncontextmenu = (e) => e.preventDefault()

  function sampleDrive(s: Pick<AirBody, 'v' | 'vx' | 'ground' | 'air'>, dt: number) {
    const speed = Math.hypot(s.v, s.vx)
    const flying = input.level !== 'glacier' && !s.ground && s.air.jumping
    controls.read(input, keys, preferences.sensitivity, dt, speed, s.vx)
    if (input.level !== 'glacier')
      controls.applyTricks(input, flying ? s.air.airtime : 0, dt, keys.has('Space'))
    const swipes = touch.swipes
    if (swipes) swipeRide(swipes, input, keys, speed, flying, dt)
  }

  return { reset, sampleDrive }
}
