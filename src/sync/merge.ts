import type { LearningCard, ReviewLog, Settings } from '../core/backup'

/**
 * Merging this device's progress with the copy in the learner's Google
 * Drive. Cards: the newer copy of each card wins. Answer logs only ever add
 * up (the same answer is matched by its id). Settings: the newer settings
 * win, except the voice, which belongs to each device.
 */

/** When a card was last written, as well as its fields tell. Day strings sort before same-day times. */
export function cardStamp(c: LearningCard): string {
  return c.updatedAt ?? c.lastAnsweredDay ?? c.createdDay ?? ''
}

/** A log's identity: its id, or for logs written before sync existed, its contents. */
export function logKey(l: ReviewLog): string {
  return l.id ?? `${l.answeredAt}|${l.cardId}|${l.mode}|${l.correct ? 1 : 0}|${l.isPractice ? 1 : 0}`
}

export function mergeCards(local: LearningCard[], remote: LearningCard[]): LearningCard[] {
  const byId = new Map(local.map((c) => [c.id, c]))
  for (const r of remote) {
    const mine = byId.get(r.id)
    if (!mine) byId.set(r.id, r)
    else {
      const a = cardStamp(mine)
      const b = cardStamp(r)
      // Same time: the card that has climbed further has seen more answers.
      if (b > a || (b === a && r.box > mine.box)) byId.set(r.id, r)
    }
  }
  return [...byId.values()].sort((x, y) => x.id.localeCompare(y.id))
}

export function mergeLogs(local: ReviewLog[], remote: ReviewLog[]): ReviewLog[] {
  const byKey = new Map(local.map((l) => [logKey(l), l]))
  for (const r of remote) if (!byKey.has(logKey(r))) byKey.set(logKey(r), r)
  return [...byKey.values()].sort((a, b) => a.answeredAt.localeCompare(b.answeredAt))
}

export function mergeSettings(local: Settings, remote: Settings | undefined): Settings {
  if (!remote) return local
  const newer = (remote.updatedAt ?? '') > (local.updatedAt ?? '') ? remote : local
  return { ...newer, voiceURI: local.voiceURI }
}
