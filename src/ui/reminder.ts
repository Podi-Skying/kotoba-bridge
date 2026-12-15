import type { App } from '../app'
import { pickReminder } from '../data/reminders'
import { reminderContext } from '../core/reminderContext'
import { loadReminderPrefs, saveReminderPrefs } from '../core/reminderPrefs'
import type { LearningCard, ReviewLog } from '../core/backup'
import { h } from './dom'

/** The app icon's red number: review cards left today. Needs iOS 16.4+ home screen app with notifications allowed. */
export function updateBadge(due: number) {
  const nav = navigator as Navigator & { setAppBadge?: (n?: number) => Promise<void>; clearAppBadge?: () => Promise<void> }
  try {
    if (due > 0 && loadReminderPrefs().on) void nav.setAppBadge?.(due).catch(() => {})
    else void nav.clearAppBadge?.().catch(() => {})
  } catch {
    // Not supported here.
  }
}

/** そら's message on the home screen, about the learner's own words. Tapping it starts the right thing. */
export function reminderBanner(app: App, cards: LearningCard[], logs: ReviewLog[], now = new Date()): HTMLElement | '' {
  const prefs = loadReminderPrefs()
  if (!prefs.on) return ''
  const ctx = reminderContext(app.lesson, cards, logs, app.settings, now)
  const msg = pickReminder(ctx, prefs.lastId)
  saveReminderPrefs({ ...prefs, lastId: msg.id })
  const target = ctx.due ? 'review' : ctx.newLeft ? 'learn' : 'slideshow'
  return h(
    'button',
    { class: 'reminder', 'data-testid': 'reminder', 'data-id': msg.id, onclick: () => app.go(target) },
    h('img', { src: `${import.meta.env.BASE_URL}art/sora/face.webp`, alt: '', 'aria-hidden': 'true', draggable: 'false' }),
    h('span', { class: 'reminder-text' }, h('strong', {}, ctx.streak >= 2 ? `そら先生より ・ 連続${ctx.streak}日` : 'そら先生より'), h('span', {}, msg.text)),
  )
}
