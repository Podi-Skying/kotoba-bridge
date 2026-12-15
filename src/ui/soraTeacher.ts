// そら先生 in the home bar: tap him and he hops, changes pose, says a line
// in his little-boy voice, and a card tells that English lessons are on
// the way. Tap him again inside the card for another line.

import { SORA_DIALOG, SORA_VOICE, SoraTalker, type SoraVoiceLine } from '../core/soraVoice'
import type { SoraPose } from '../core/sora'
import { isRecording } from '../recordings/recorder'
import { h } from './dom'
import { reducedMotion, spring } from './motion'
import { soundsEnabled } from './sound'
import { soraSrc } from './sora'

const talker = new SoraTalker(SORA_VOICE)
let voice: HTMLAudioElement | null = null

export const soraClipUrl = (id: string) => `${import.meta.env.BASE_URL}audio/sora/${id}.mp3`

/** Stops そら's voice (another sound or the microphone needs the speaker). */
export function stopSoraVoice() {
  if (!voice) return
  voice.pause()
  voice = null
}

function sayAloud(line: SoraVoiceLine) {
  stopSoraVoice()
  // Never over a recording, and only with sounds on (設定 → 正解・不正解の音).
  if (!soundsEnabled() || isRecording()) return
  const a = new Audio(soraClipUrl(line.id))
  a.dataset.sora = line.id
  voice = a
  void a.play().catch(() => {
    if (voice === a) voice = null
  })
}

/** A squash-and-stretch hop: lively, short, and grabbed mid-way by the next tap. */
function hop(el: HTMLElement) {
  if (reducedMotion()) return
  for (const a of el.getAnimations()) if ((a as Animation & { id: string }).id === 'sora-hop') a.cancel()
  const anim = el.animate(
    [
      { transform: 'translateY(0) scale(1, 1)' },
      { transform: 'translateY(0) scale(1.12, 0.86)', offset: 0.16 },
      { transform: 'translateY(-18%) scale(0.92, 1.1)', offset: 0.42 },
      { transform: 'translateY(0) scale(1.06, 0.95)', offset: 0.72 },
      { transform: 'translateY(0) scale(1, 1)' },
    ],
    { duration: 520, easing: 'cubic-bezier(.3,.7,.4,1)' },
  )
  anim.id = 'sora-hop'
}

/** The round そら face in the home bar, as a 44pt button. */
export function soraAvatarButton(): HTMLElement {
  const img = h('img', { class: 'nav-avatar', src: `${import.meta.env.BASE_URL}art/sora/face.webp`, alt: '', draggable: 'false' })
  const btn = h(
    'button',
    {
      class: 'nav-avatar-btn',
      'aria-label': 'そら先生',
      'aria-description': 'タップすると そら先生が おしゃべりします',
      'aria-haspopup': 'dialog',
      'data-testid': 'sora-avatar',
      onclick: () => {
        hop(img)
        openSoraDialog(btn)
      },
    },
    img,
  )
  return btn
}

let openCard: { talk(): void; close(instant?: boolean): void } | null = null

export function openSoraDialog(from?: HTMLElement) {
  if (openCard) return openCard.talk()
  const still = reducedMotion()
  const returnFocus = (from ?? document.activeElement) as HTMLElement | null

  // The picture: one image, its pose swapped with a cross-fade.
  const pic = h('img', { class: 'sora-pic', alt: '', draggable: 'false', src: soraSrc('wave') }) as HTMLImageElement
  const bubble = h('p', { class: 'sora-bubble', 'aria-live': 'polite', 'data-testid': 'sora-line', lang: 'ja' })
  const stage = h(
    'button',
    { class: 'sora-stage', 'aria-label': 'そら先生と おしゃべりする', 'data-testid': 'sora-talk', onclick: () => talk() },
    h('span', { class: 'sora-glow', 'aria-hidden': 'true' }),
    pic,
  )
  const heading = h('h2', { id: 'sora-dialog-title', class: 'rec-sheet-title', tabindex: '-1' }, SORA_DIALOG.title)
  const done = h('button', { class: 'btn plain rec-sheet-done', 'data-testid': 'sora-dialog-close', onclick: () => close() }, SORA_DIALOG.close)
  const card = h(
    'div',
    { class: 'paper rec-sheet sora-dialog', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'sora-dialog-title', 'data-testid': 'sora-dialog' },
    h('span', { class: 'sora-grabber', 'aria-hidden': 'true' }),
    h('div', { class: 'rec-sheet-head' }, heading, done),
    h('div', { class: 'sora-row' }, stage, bubble),
    h('p', { class: 'sora-soon', lang: 'ja' }, SORA_DIALOG.soon),
    h('p', { class: 'sora-more', lang: 'ja' }, SORA_DIALOG.more),
    h(
      'div',
      { class: 'sora-langs', role: 'list', 'aria-label': SORA_DIALOG.languagesTitle },
      h('p', { class: 'sora-langs-title' }, SORA_DIALOG.languagesTitle),
      SORA_DIALOG.languages.map((l) =>
        h('div', { class: `sora-lang ${l.ready ? 'ready' : ''}`, role: 'listitem' }, h('span', { class: 'sora-lang-name' }, l.name), h('span', { class: 'sora-lang-state' }, l.ready ? `✓ ${l.state}` : l.state)),
      ),
    ),
    h('p', { class: 'sora-hint' }, SORA_DIALOG.hint),
  )
  const backdrop = h('div', { class: 'sheet-backdrop', onclick: () => close() })
  const layer = h('div', { class: 'sheet-layer sora-layer' }, backdrop, card)
  document.body.append(layer)

  let pose: SoraPose = 'wave'
  function setPose(next: SoraPose) {
    if (next === pose) return
    pose = next
    pic.dataset.pose = next
    // Cross-fade to the new pose (the only motion with reduced motion on).
    const swap = () => (pic.src = soraSrc(next))
    if (still) {
      swap()
      pic.animate([{ opacity: 0.2 }, { opacity: 1 }], { duration: 220, easing: 'ease-out' })
    } else {
      pic.animate([{ opacity: 1 }, { opacity: 0.35 }], { duration: 90, easing: 'ease-in' }).onfinish = () => {
        swap()
        pic.animate([{ opacity: 0.35 }, { opacity: 1 }], { duration: 160, easing: 'ease-out' })
      }
    }
  }

  function talk(first?: string) {
    const line = talker.next(performance.now(), first)
    if (!line) {
      // Reopened too soon after the last line: show the words, stay quiet.
      if (!bubble.textContent) bubble.textContent = SORA_DIALOG.soon
      return
    }
    bubble.textContent = line.text
    card.dataset.line = line.id
    setPose(line.pose)
    hop(stage)
    if (!still) bubble.animate([{ opacity: 0, transform: 'translateY(4px) scale(0.96)' }, { opacity: 1, transform: 'none' }], { duration: 220, easing: 'cubic-bezier(.2,.9,.3,1)' })
    sayAloud(line)
  }

  // In: rises from the bottom (critically damped), backdrop fades.
  backdrop.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 200, easing: 'ease-out' })
  if (still) card.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 180 })
  else spring(card.getBoundingClientRect().height || 520, 0, { damping: 1, response: 0.32, onUpdate: (y) => (card.style.transform = `translateY(${y}px)`) })
  heading.focus({ preventScroll: true })

  // Swipe down to close, following the finger 1:1.
  let startY = 0
  let dragging = false
  let lastY = 0
  let lastT = 0
  let vel = 0
  card.addEventListener('pointerdown', (e) => {
    if ((e.target as Element).closest('button')) return
    dragging = true
    startY = lastY = e.clientY
    lastT = e.timeStamp
    vel = 0
    card.setPointerCapture(e.pointerId)
  })
  card.addEventListener('pointermove', (e) => {
    if (!dragging) return
    const dy = Math.max(0, e.clientY - startY)
    const dt = Math.max(1, e.timeStamp - lastT)
    vel = ((e.clientY - lastY) / dt) * 1000
    lastY = e.clientY
    lastT = e.timeStamp
    card.style.transform = `translateY(${dy}px)`
  })
  const release = (e: PointerEvent) => {
    if (!dragging) return
    dragging = false
    const dy = Math.max(0, e.clientY - startY)
    if (dy > 110 || vel > 700) close(false, vel)
    else if (dy > 0) spring(dy, 0, { damping: 1, response: 0.3, velocity: -vel, onUpdate: (y) => (card.style.transform = `translateY(${y}px)`) })
  }
  card.addEventListener('pointerup', release)
  card.addEventListener('pointercancel', release)

  // Focus stays inside; Escape closes; leaving the page closes.
  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'Escape') return close()
    if (e.key !== 'Tab') return
    const items = [...card.querySelectorAll<HTMLElement>('button')]
    const first = items[0]
    const last = items[items.length - 1]
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault()
      last.focus()
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault()
      first.focus()
    }
  }
  document.addEventListener('keydown', onKey)
  const onLeave = () => close(true)
  window.addEventListener('hashchange', onLeave)

  let closed = false
  function close(instant = false, velocity = 0) {
    if (closed) return
    closed = true
    openCard = null
    stopSoraVoice()
    document.removeEventListener('keydown', onKey)
    window.removeEventListener('hashchange', onLeave)
    const finish = () => {
      layer.remove()
      if (returnFocus?.isConnected) returnFocus.focus({ preventScroll: true })
    }
    if (instant) return finish()
    backdrop.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 180, easing: 'ease-in', fill: 'forwards' })
    const from = new DOMMatrixReadOnly(getComputedStyle(card).transform).m42 || 0
    if (still) card.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 160, fill: 'forwards' }).onfinish = finish
    else spring(from, card.getBoundingClientRect().height + from || 520, { damping: 1, response: 0.28, velocity, onUpdate: (y) => (card.style.transform = `translateY(${y}px)`), onComplete: finish })
  }

  openCard = { talk: () => talk(), close }
  // His first words say what this card is about.
  talk('greet-1')
}
