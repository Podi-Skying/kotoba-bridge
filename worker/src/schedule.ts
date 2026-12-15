// What the push server keeps for one iPhone, and when to send.
// Nothing here identifies the learner: no name, email or Google account.

import { pickReminder, type ReminderContext } from '../../src/data/reminders'
import type { Subscription } from './webpush'

export interface PushWord {
  /** Hanzi, e.g. 学习 */
  h: string
  /** Pinyin, e.g. xuéxí */
  p: string
}

export interface PushDay {
  /** YYYY-MM-DD in the learner's time zone. */
  day: string
  /** Review cards due that day. */
  due: number
  /** A few of those words (at most 3). */
  words: PushWord[]
}

export interface PushRecord {
  sub: Subscription
  /** "HH:MM" local time. */
  time: string
  /** IANA time zone, e.g. Asia/Tokyo. */
  tz: string
  days: PushDay[]
  /** Local day of the last reminder sent, and its message id (never the same twice in a row). */
  lastDay?: string
  lastId?: string
}

export const PUSH_HOSTS = [/^web\.push\.apple\.com$/, /^fcm\.googleapis\.com$/, /^updates\.push\.services\.mozilla\.com$/, /\.notify\.windows\.com$/, /^android\.googleapis\.com$/]
const DAY = /^\d{4}-\d{2}-\d{2}$/
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/
const str = (x: unknown, max: number) => typeof x === 'string' && x.length > 0 && x.length <= max

/** Checks a request body from the app; returns the clean record or an error message. */
export function parseRecord(body: unknown): PushRecord | string {
  const b = body as Partial<PushRecord> | null
  if (!b || typeof b !== 'object') return 'bad body'
  const sub = b.sub as Subscription | undefined
  if (!sub || !str(sub.endpoint, 1000) || !str(sub.keys?.p256dh, 200) || !str(sub.keys?.auth, 100)) return 'bad subscription'
  let url: URL
  try {
    url = new URL(sub.endpoint)
  } catch {
    return 'bad endpoint'
  }
  if (url.protocol !== 'https:' || !PUSH_HOSTS.some((r) => r.test(url.hostname))) return 'unknown push service'
  if (!str(b.time, 5) || !TIME.test(b.time!)) return 'bad time'
  if (!str(b.tz, 64)) return 'bad time zone'
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: b.tz })
  } catch {
    return 'bad time zone'
  }
  if (!Array.isArray(b.days) || b.days.length > 8) return 'bad days'
  const days: PushDay[] = []
  for (const d of b.days) {
    if (!d || !str(d.day, 10) || !DAY.test(d.day) || !Number.isInteger(d.due) || d.due < 0 || d.due > 9999) return 'bad day'
    if (!Array.isArray(d.words) || d.words.length > 3) return 'bad words'
    const words = d.words.map((w) => ({ h: String(w?.h ?? '').slice(0, 12), p: String(w?.p ?? '').slice(0, 40) })).filter((w) => w.h && w.p)
    days.push({ day: d.day, due: d.due, words })
  }
  return { sub: { endpoint: sub.endpoint, keys: { p256dh: sub.keys.p256dh, auth: sub.keys.auth } }, time: b.time!, tz: b.tz!, days }
}

/** Local day and minutes since midnight in a time zone. */
export function localNow(now: Date, tz: string): { day: string; minutes: number } {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
      .formatToParts(now)
      .map((p) => [p.type, p.value]),
  )
  return { day: `${parts.year}-${parts.month}-${parts.day}`, minutes: Number(parts.hour) * 60 + Number(parts.minute) }
}

/** Sends at most once a day, from the chosen time until 2 hours later (a missed cron run still sends). Only when reviews are waiting. */
export function shouldSend(r: PushRecord, now: Date): PushDay | null {
  const { day, minutes } = localNow(now, r.tz)
  if (r.lastDay === day) return null
  const [hh, mm] = r.time.split(':').map(Number)
  const at = hh * 60 + mm
  if (minutes < at || minutes >= at + 120) return null
  const today = r.days.find((d) => d.day === day)
  return today && today.due > 0 ? today : null
}

export interface PushMessage {
  id: string
  title: string
  body: string
  url: string
  badge: number
}

export function buildMessage(today: PushDay, lastId: string | null, appUrl: string, random: () => number = Math.random): PushMessage {
  const w = today.words.length ? today.words[Math.floor(random() * today.words.length)] : undefined
  const ctx: ReminderContext = {
    due: today.due,
    dueWord: w ? { hanzi: w.h, pinyin: w.p } : undefined,
    streak: 0,
    daysAway: null,
    newLeft: 0,
    learned: 0,
    total: 0,
  }
  const m = pickReminder(ctx, lastId, random)
  return { id: m.id, title: 'そら先生', body: m.text, url: `${appUrl}#/review`, badge: today.due }
}

/** KV key for a subscription: a hash of its endpoint. */
export async function recordKey(endpoint: string): Promise<string> {
  const d = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(endpoint)))
  return 'sub:' + [...d].map((b) => b.toString(16).padStart(2, '0')).join('')
}
