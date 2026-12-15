// A bottom sheet (form or confirmation) and a short toast with an action.
// Same look and motion as the recorder sheet.

import { h, type Child } from './dom'
import { reducedMotion, spring } from './motion'

export interface Sheet {
  card: HTMLElement
  close(instant?: boolean): void
}

let open: Sheet | null = null

export function openSheet(opts: { title: string; testId: string; doneLabel?: string; children: Child[]; onClose?: () => void; role?: 'dialog' | 'alertdialog' }): Sheet {
  open?.close(true)
  const returnFocus = document.activeElement as HTMLElement | null
  const titleId = `${opts.testId}-title`
  const heading = h('h2', { id: titleId, class: 'rec-sheet-title', tabindex: '-1' }, opts.title)
  const done = h('button', { class: 'btn plain rec-sheet-done', 'data-testid': `${opts.testId}-close`, onclick: () => sheet.close() }, opts.doneLabel ?? 'キャンセル')
  const card = h(
    'div',
    { class: 'paper rec-sheet', role: opts.role ?? 'dialog', 'aria-modal': 'true', 'aria-labelledby': titleId, 'data-testid': opts.testId },
    h('div', { class: 'rec-sheet-head' }, heading, done),
    ...opts.children,
  )
  const backdrop = h('div', { class: 'sheet-backdrop', onclick: () => sheet.close() })
  const layer = h('div', { class: 'sheet-layer' }, backdrop, card)
  document.body.append(layer)
  const still = reducedMotion()
  backdrop.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 200, easing: 'ease-out' })
  if (still) card.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 180 })
  else spring(card.getBoundingClientRect().height || 480, 0, { damping: 1, response: 0.32, onUpdate: (y) => (card.style.transform = `translateY(${y}px)`) })
  heading.focus({ preventScroll: true })
  const onKey = (e: KeyboardEvent) => e.key === 'Escape' && sheet.close()
  document.addEventListener('keydown', onKey)
  const onLeave = () => sheet.close(true)
  window.addEventListener('hashchange', onLeave)
  let closed = false

  const sheet: Sheet = {
    card,
    close(instant = false) {
      if (closed) return
      closed = true
      if (open === sheet) open = null
      document.removeEventListener('keydown', onKey)
      window.removeEventListener('hashchange', onLeave)
      const finish = () => {
        layer.remove()
        if (returnFocus?.isConnected) returnFocus.focus({ preventScroll: true })
        opts.onClose?.()
      }
      if (instant) return finish()
      backdrop.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 180, easing: 'ease-in' })
      if (still) card.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 160 }).onfinish = finish
      else spring(0, card.getBoundingClientRect().height || 480, { damping: 1, response: 0.28, onUpdate: (y) => (card.style.transform = `translateY(${y}px)`), onComplete: finish })
    },
  }
  open = sheet
  return sheet
}

/** A short message at the bottom, with one action (such as 元に戻す), gone after `ms`. */
export function showToast(text: string, action?: { label: string; run: () => void }, ms = 5000) {
  document.querySelector('.toast')?.remove()
  const btn = action
    ? h('button', { class: 'toast-action', 'data-testid': 'toast-action', onclick: () => {
        action.run()
        el.remove()
      } }, action.label)
    : ''
  const el = h('div', { class: 'toast', role: 'status', 'aria-live': 'polite', 'data-testid': 'toast' }, h('span', {}, text), btn)
  document.body.append(el)
  if (!reducedMotion()) el.animate([{ opacity: 0, transform: 'translate(-50%, 12px)' }, { opacity: 1, transform: 'translate(-50%, 0)' }], { duration: 220, easing: 'cubic-bezier(.2,.8,.3,1)' })
  setTimeout(() => el.remove(), ms)
}
