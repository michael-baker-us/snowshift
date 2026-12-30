import { JumpSwipe } from './swipes.ts'
import type { Sled } from '../physics/sled.ts'
import {
  RideControls,
  swipeRide,
  swipeTricks,
  trickKeys,
  type RideInput,
  type Stick,
} from './controls.ts'
import type { TouchControls } from './touch.ts'
import { el, onInterrupt } from '../../shared/dom.ts'

// Shared gestures and keyboard timing for skis, snowboard and snowmobile.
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
  const surface = el('#slope')
  const keys = new Set<string>()
  const controls = new RideControls()
  const stick = el('#stick')
  const speedStick = el('#speedStick')
  const jump = new JumpSwipe()
  let grabTouch: number | undefined
  let fallen = false,
    canRise = false,
    heldGrab = false
  function clearContact() {
    controls.reset()
    touch.reset()
    jump.reset()
    grabTouch = undefined
    stick.style.display = speedStick.style.display = 'none'
  }
  function reset() {
    fallen = canRise = heldGrab = false
    clearContact()
    input.slash = 0
    input.grab = input.jumpHeld = false
    input.jump = input.switchStance = false
    input.trick = null
    input.spinPressure = input.flipPressure = 0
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
    if (state() === 'running' && !fallen) {
      controls.keyDown(e.code)
      const trick = trickKeys[e.code]
      if (trick) input.trick = trick
    }
    if (state() === 'running' && e.code === 'Digit1') el('#live-weather').click()
    if (state() === 'running' && e.code === 'Digit2') el('#live-lighting').click()
    if (state() === 'running' && e.code === 'Digit3') el('#live-style').click()
    if (state() === 'running' && e.code === 'Digit4') el('#live-rider').click()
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
      if (!heldGrab) input.jump = true
      heldGrab = false
    }
    keys.delete(e.code)
  })
  onInterrupt(() => {
    if (state() === 'running') settings()
  })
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
    el.style.setProperty('--pressure', point.drive < 0 ? 'var(--blue)' : '#fff')
    const thumb = el.firstElementChild as HTMLElement
    thumb.style.transform = `translate3d(${x}px, ${y}px, 0)`
  }
  touch.onGesture = (cue, tricks) => {
    if (!tricks) controls.pointDownhill(false)
    if (tricks && cue !== 'center') input.trick = swipeTricks[cue]
  }
  surface.onpointerdown = (e) => {
    if (state() !== 'running' || (controls.stick && controls.speed) || e.button !== 0) return
    if (fallen) {
      if (canRise) input.jump = true
      return
    }
    if (input.jump) touch.tricks = true
    const { pointerId, clientX, clientY } = e
    const swipes = touch.swipes
    if (touch.tricks && swipes?.trick && grabTouch === undefined) {
      grabTouch = pointerId
      surface.setPointerCapture(pointerId)
      return
    }
    if (
      swipes &&
      !swipes.press(pointerId, clientX, clientY, innerWidth, innerHeight, preferences.sensitivity)
    )
      return
    surface.setPointerCapture(pointerId)
    if (!controls.stick && !controls.speed) jump.press(e, touch.tricks)
    if (swipes) return
    controls.press(pointerId, clientX, clientY, innerWidth, innerHeight, preferences.sensitivity)
    drawStick(stick, controls.stick)
    drawStick(speedStick, controls.speed)
  }
  function releaseStick(id: number, cancel: boolean, tap?: PointerEvent) {
    controls.release(id, cancel, tap, touch.tricks)
    drawStick(stick, controls.stick)
    drawStick(speedStick, controls.speed)
  }
  function discardStroke(id: number) {
    if (touch.swipes) touch.swipes.discard(id)
    else releaseStick(id, true)
  }
  function move(e: PointerEvent) {
    if (jump.move(e, touch.tricks)) {
      discardStroke(e.pointerId)
      input.jump = true
      return
    }
    if (touch.swipes) return touch.move(e)
    const point = controls.move(e.pointerId, e.clientX, e.clientY)
    if (point) drawStick(point === controls.stick ? stick : speedStick, point)
  }
  surface.onpointermove = move
  surface.onlostpointercapture =
    surface.onpointerup =
    surface.onpointercancel =
      (e) => {
        if (e.pointerId === grabTouch) {
          grabTouch = undefined
          return
        }
        if (e.type === 'pointerup') move(e)
        const held = jump.release(e)
        if (held && e.type === 'pointerup') return discardStroke(e.pointerId)
        const tap = input.rider !== 'snowmobile' ? e : undefined
        if (touch.swipes) {
          if (touch.release(e)) controls.tap(tap, touch.tricks)
        } else releaseStick(e.pointerId, e.type !== 'pointerup', tap)
      }
  surface.oncontextmenu = (e) => e.preventDefault()

  function sampleDrive(
    s: Pick<Sled, 'v' | 'vx' | 'ground' | 'air' | 'fallen' | 'canRise' | 'grind'>,
    dt: number,
  ) {
    if (s.fallen && !fallen) clearContact()
    const grinding = !!s.grind
    fallen = s.fallen
    canRise = s.canRise
    if (fallen) {
      input.jumpHeld = input.grab = false
      input.turn = input.tuck = input.throttle = input.brake = input.slash = 0
      input.trick = null
      input.spinPressure = input.flipPressure = 0
      return
    }
    const speed = Math.hypot(s.v, s.vx)
    const inJump = !s.ground && s.air.jumping
    // A J press used for an airborne grab is spent even if the key
    // comes up just after the board touches down.
    if (inJump && keys.has('KeyJ')) heldGrab = true
    input.jumpHeld = jump.held(inJump) || (keys.has('KeyJ') && (inJump || !heldGrab))
    controls.read(input, keys, preferences.sensitivity, dt, speed, s.vx)
    if (!inJump) grabTouch = undefined
    if (grabTouch !== undefined) input.grab = true
    controls.applyTricks(
      input,
      inJump ? s.air.airtime : 0,
      dt,
      keys.has('Space'),
      s.air.duration,
      grinding,
    )
    const swipes = touch.swipes
    if (swipes) swipeRide(swipes, input, keys, speed, inJump, dt, grinding)
    if (grinding && input.jump && jump.lateral) input.turn = jump.lateral
    jump.lateral = 0
  }

  return { reset, sampleDrive }
}
