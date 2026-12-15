// 「新しくなったよ」: the latest release note as a paper card sliding up
// from the bottom. Shown once on the home screen after an update, and again
// from Settings → 更新のおしらせ.

import { RELEASE } from '../data/release'
import { LAST_SEEN_KEY, shouldShowRelease } from '../core/release'
import { isOnboarded } from '../screens/welcome'
import { h } from './dom'
import { reducedMotion, spring } from './motion'
import { soraImage } from './sora'

function lastSeen(): string | null {
  try {
    return localStorage.getItem(LAST_SEEN_KEY)
  } catch {
    return RELEASE.version // storage blocked: never nag
  }
}

/** Marks the current note as seen (dismissing it, or finishing the first-run tour). */
export function markReleaseSeen() {
  try {
    localStorage.setItem(LAST_SEEN_KEY, RELEASE.version)
  } catch {
    // ignore
  }
}

export function releaseDue(): boolean {
  return shouldShowRelease({ version: RELEASE.version, lastSeen: lastSeen(), onboarded: isOnboarded() })
}

let open = false

/** Opens the note over the page. */
export function showReleaseNote(host: HTMLElement = document.body) {
  if (open) return
  open = true
  const returnFocus = document.activeElement as HTMLElement | null
  const titleId = 'release-title'
  const ok = h('button', { class: 'btn primary release-ok', 'data-testid': 'release-ok', onclick: () => close() }, 'OK')
  const title = h('h2', { id: titleId, class: 'release-title', tabindex: '-1' }, '新しくなったよ')
  const card = h(
    'div',
    { class: 'paper release-card', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': titleId, 'data-testid': 'release-note', 'data-version': RELEASE.version },
    RELEASE.pose ? soraImage(RELEASE.pose, { size: 'md', withPlaceholder: false }) : '',
    title,
    h('p', { class: 'release-date' }, RELEASE.date),
    h('ul', { class: 'release-list' }, RELEASE.bullets.map((b) => h('li', {}, b))),
    ok,
  )
  const backdrop = h('div', { class: 'sheet-backdrop', onclick: () => close() })
  const layer = h('div', { class: 'sheet-layer release-layer' }, backdrop, card)
  host.append(layer)

  const still = reducedMotion()
  backdrop.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 200, easing: 'ease-out' })
  if (still) card.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 180 })
  else spring(card.getBoundingClientRect().height || 480, 0, { damping: 1, response: 0.34, onUpdate: (y) => (card.style.transform = `translateY(${y}px)`) })
  // VoiceOver and keyboards start on the title.
  title.focus({ preventScroll: true })

  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'Escape') close()
    if (e.key === 'Tab') {
      // Only one control: keep focus inside.
      e.preventDefault()
      ok.focus()
    }
  }
  document.addEventListener('keydown', onKey)
  // Leaving the page closes it without marking it seen... except the user saw it: mark on any close.
  const onLeave = () => close(true)
  window.addEventListener('hashchange', onLeave)

  function close(instant = false) {
    if (!open) return
    open = false
    markReleaseSeen()
    document.removeEventListener('keydown', onKey)
    window.removeEventListener('hashchange', onLeave)
    const done = () => {
      layer.remove()
      if (returnFocus?.isConnected) returnFocus.focus({ preventScroll: true })
    }
    if (instant) return done()
    backdrop.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 180, easing: 'ease-in' })
    if (still) card.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 160 }).onfinish = done
    else spring(0, card.getBoundingClientRect().height || 480, { damping: 1, response: 0.28, onUpdate: (y) => (card.style.transform = `translateY(${y}px)`), onComplete: done })
  }
}
