// Real push notifications (phase 2): the iPhone subscribes with Web Push and
// a small Cloudflare Worker (worker/) sends そら's daily reminder at the
// chosen time. The server gets only an anonymous push subscription, the
// time, the time zone, and per-day review counts with up to 3 words
// (hanzi + pinyin). Never a name, an email or the Google account.

import { addDays, dayOf } from '../core/calendarDay'
import { hanzi, type Lesson, type Script } from '../core/content'
import { forecast } from '../core/stats'
import { dueCards } from '../core/leitner'
import type { LearningCard } from '../core/backup'

export const VAPID_PUBLIC = 'BCXoWK6jN1Q-dO5DOonhbbuLXaMzMjoReCDfM4YjrnUybsuAUB2b_2A7QymJokgJA3oimvCpx0j3gD36NfD3LB8'
/** The Worker (worker/, deployed to the owner's Cloudflare account). */
export const PUSH_URL = 'https://kotoba-bridge-push.kotoba-bridge.workers.dev'

const PUSH_KEY = 'kb-push'

export type PushSupport = 'ok' | 'home-screen' | 'unsupported'

const isIos = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
export const isStandalone = () =>
  matchMedia('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone === true

/** On iPhone, Web Push works only in the app added to the Home Screen (iOS 16.4 or later). */
export function pushSupport(): PushSupport {
  const has = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window
  if (isIos() && !isStandalone()) return 'home-screen'
  return has && PUSH_URL ? 'ok' : 'unsupported'
}

export const pushOn = () => localStorage.getItem(PUSH_KEY) === 'on'

export interface PushDay {
  day: string
  due: number
  words: { h: string; p: string }[]
}

/** Review counts for today (what is left) and the next 6 days, with up to 3 words each. */
export function pushSchedule(lesson: Lesson, cards: readonly LearningCard[], script: Script, now: Date): PushDay[] {
  const today = dayOf(now)
  const byWord = new Map(lesson.words.map((w) => [w.id, w]))
  const word = (id: string) => {
    const w = byWord.get(id)
    return w ? { h: hanzi(w, script), p: w.pinyin } : null
  }
  const due0 = dueCards(cards, now)
  return forecast(cards, now, 7).map((d, i) => {
    const ids = i === 0 ? due0.map((c) => c.wordId) : cards.filter((c) => !c.suspended && c.dueDay === addDays(today, i)).map((c) => c.wordId)
    const words = [...new Set(ids)]
      .slice(0, 3)
      .map(word)
      .filter((w): w is { h: string; p: string } => !!w)
    return { day: d.day, due: d.count, words }
  })
}

function urlKey(b64: string): Uint8Array {
  const s = atob(b64.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (b64.length % 4)) % 4))
  return Uint8Array.from(s, (c) => c.charCodeAt(0))
}

async function post(path: string, body: unknown): Promise<void> {
  const res = await fetch(PUSH_URL + path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
  if (!res.ok) throw new Error(`push server ${res.status}`)
}

export interface PushInfo {
  time: string
  days: PushDay[]
}

const timeZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone

/**
 * Asks for permission (must follow a tap), subscribes, and registers with
 * the server. Returns a Japanese message on failure.
 */
export async function enablePush(info: PushInfo): Promise<string | null> {
  if (pushSupport() !== 'ok') return 'この画面では通知を使えません。'
  const permission = await Notification.requestPermission()
  if (permission !== 'granted') return '通知が許可されませんでした。iPhoneの「設定」→「通知」→「ことば」で オンにできます。'
  try {
    const reg = await navigator.serviceWorker.ready
    const sub = (await reg.pushManager.getSubscription()) ?? (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlKey(VAPID_PUBLIC) as BufferSource }))
    await post('/subscribe', { sub: sub.toJSON(), time: info.time, tz: timeZone(), days: info.days })
    localStorage.setItem(PUSH_KEY, 'on')
    return null
  } catch {
    return '通知の登録に失敗しました。電波のよいところで もう一度ためしてください。'
  }
}

/** Unsubscribes on this iPhone and deletes the server's copy. */
export async function disablePush(): Promise<void> {
  localStorage.removeItem(PUSH_KEY)
  try {
    const reg = await navigator.serviceWorker.ready
    const sub = await reg.pushManager.getSubscription()
    if (sub) {
      await post('/unsubscribe', { endpoint: sub.endpoint }).catch(() => {})
      await sub.unsubscribe()
    }
  } catch {
    // Nothing more to do.
  }
}

/** Sends fresh counts and the time after studying or a change, so the reminder matches today. Quiet on failure. */
export async function refreshPush(info: PushInfo): Promise<void> {
  if (!pushOn() || pushSupport() !== 'ok') return
  try {
    const reg = await navigator.serviceWorker.ready
    const sub = await reg.pushManager.getSubscription()
    if (!sub) {
      localStorage.removeItem(PUSH_KEY) // permission was taken away in iOS Settings
      return
    }
    await post('/subscribe', { sub: sub.toJSON(), time: info.time, tz: timeZone(), days: info.days })
  } catch {
    // Offline: the next visit tries again.
  }
}
