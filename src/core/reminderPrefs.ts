// Reminder preferences. They belong to this device (not synced).

export interface ReminderPrefs {
  /** Home banner and app icon badge. */
  on: boolean
  /** "HH:MM": used for the calendar reminder (and later the push). */
  time: string
  /** Last message shown, so the next one is different. */
  lastId: string | null
}

export const REMINDER_KEY = 'kb-reminder'
export const DEFAULT_REMINDER: ReminderPrefs = { on: true, time: '19:00', lastId: null }

export function parseReminderPrefs(raw: string | null): ReminderPrefs {
  try {
    const p = { ...DEFAULT_REMINDER, ...(JSON.parse(raw ?? '{}') as Partial<ReminderPrefs>) }
    return {
      on: p.on !== false,
      time: /^([01]\d|2[0-3]):[0-5]\d$/.test(String(p.time)) ? String(p.time) : DEFAULT_REMINDER.time,
      lastId: typeof p.lastId === 'string' ? p.lastId : null,
    }
  } catch {
    return { ...DEFAULT_REMINDER }
  }
}

export function loadReminderPrefs(): ReminderPrefs {
  return parseReminderPrefs(localStorage.getItem(REMINDER_KEY))
}

export function saveReminderPrefs(p: ReminderPrefs) {
  localStorage.setItem(REMINDER_KEY, JSON.stringify(p))
}
