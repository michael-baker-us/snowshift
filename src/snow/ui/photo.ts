import { el } from '../../shared/dom.ts'

export function bindPhotoMode(dialog: HTMLDialogElement, lookBack: (active: boolean) => void) {
  function photo(ev: MouseEvent, uphill: boolean) {
    ev.stopPropagation()
    if (uphill) lookBack(true)
    dialog.classList.add('wl-photo')
    document.body.classList.add('wl-photo')
    const exit = () => {
      if (uphill) lookBack(false)
      dialog.classList.remove('wl-photo')
      document.body.classList.remove('wl-photo')
      dialog.removeEventListener('click', exit)
      dialog.removeEventListener('close', exit)
    }
    dialog.addEventListener('click', exit)
    dialog.addEventListener('close', exit)
  }
  el('#wl-photo').onclick = (e) => photo(e, false)
  el('#wl-look').onclick = (e) => photo(e, true)
}
