// Numbers for the 学習の記録 screen and the home screen, in the spirit of
// Anki's statistics: today, the next 7 days, the streak, a study calendar
// and how much is remembered. Everything comes from answers actually given
// (evidence), never from a "done" button.

import { addDays, compareDays, dayOf, type DayString } from './calendarDay'
import type { LearningCard, ReviewLog } from './backup'

const logDay = (l: ReviewLog) => dayOf(new Date(l.answeredAt))

/** Cards that take part in reviews (a suspended card rests until it is woken up). */
export const activeCards = <T extends Pick<LearningCard, 'suspended'>>(cards: readonly T[]) => cards.filter((c) => !c.suspended)

/** Days with at least one answer (learning or review). */
export function studyDays(logs: readonly ReviewLog[]): Set<DayString> {
  return new Set(logs.map(logDay))
}

export interface Streak {
  /** Study days in the current run. */
  days: number
  studiedToday: boolean
  /** True when the run survived a single day off (shown as a kind word, not a penalty). */
  restedOneDay: boolean
}

/**
 * Forgiving streak: one day off between study days does not break it;
 * two days off in a row do. Days off are not counted. Today not studied
 * yet never breaks it (the day is not over).
 */
export function streak(days: ReadonlySet<DayString>, now: Date): Streak {
  const today = dayOf(now)
  const studiedToday = days.has(today)
  let day = studiedToday ? today : addDays(today, -1)
  let count = 0
  let gap = 0
  let rested = false
  // Walk back day by day; the second day off in a row ends the run.
  for (let i = 0; i < 3660; i++) {
    if (days.has(day)) {
      if (gap === 1) rested = true
      count++
      gap = 0
    } else if (++gap >= 2) break
    day = addDays(day, -1)
  }
  return { days: count, studiedToday, restedOneDay: rested }
}

export interface TodayCounts {
  /** Review cards still waiting today. */
  due: number
  /** Answers given today (first attempts; retries in the same round not counted). */
  answered: number
  correct: number
  /** Words met for the first time today. */
  newWords: number
}

export function todayCounts(cards: readonly LearningCard[], logs: readonly ReviewLog[], now: Date): TodayCounts {
  const today = dayOf(now)
  const todays = logs.filter((l) => !l.isPractice && logDay(l) === today)
  return {
    due: forecast(cards, now, 1)[0].count,
    answered: todays.length,
    correct: todays.filter((l) => l.correct).length,
    newWords: new Set(cards.filter((c) => c.createdDay === today).map((c) => c.wordId)).size,
  }
}

export interface ForecastDay {
  day: DayString
  count: number
}

/**
 * Review cards due on each of the next `n` days. Day 0 is what is left
 * today: everything due by today that has not been answered today.
 */
export function forecast(cards: readonly LearningCard[], now: Date, n = 7): ForecastDay[] {
  const today = dayOf(now)
  const out: ForecastDay[] = Array.from({ length: n }, (_, i) => ({ day: addDays(today, i), count: 0 }))
  for (const c of activeCards(cards)) {
    if (compareDays(c.dueDay, today) <= 0) {
      if (c.lastAnsweredDay !== today) out[0].count++
    } else {
      const i = out.findIndex((d) => d.day === c.dueDay)
      if (i > 0) out[i].count++
    }
  }
  return out
}

/**
 * Share of review answers that were right on the first try in the last
 * `days` days (Anki's "true retention"). null until there are 5 answers.
 */
export function retention(logs: readonly ReviewLog[], now: Date, days = 30): number | null {
  const since = now.getTime() - days * 86_400_000
  const reviews = logs.filter((l) => l.mode === 'review' && !l.isPractice && Date.parse(l.answeredAt) >= since)
  if (reviews.length < 5) return null
  return Math.round((100 * reviews.filter((l) => l.correct).length) / reviews.length)
}

/** Answers per day for the last `weeks` weeks, oldest first, ending today. */
export function heatmap(logs: readonly ReviewLog[], now: Date, weeks = 12): ForecastDay[] {
  const today = dayOf(now)
  const counts = new Map<DayString, number>()
  for (const l of logs) if (!l.isPractice) counts.set(logDay(l), (counts.get(logDay(l)) ?? 0) + 1)
  const n = weeks * 7
  return Array.from({ length: n }, (_, i) => {
    const day = addDays(today, i - n + 1)
    return { day, count: counts.get(day) ?? 0 }
  })
}

export interface CardHistory {
  answers: number
  correct: number
  lastAnsweredAt?: string
}

/** First-attempt answers given for one card, learning and review. */
export function cardHistory(logs: readonly ReviewLog[], cardId: string): CardHistory {
  const mine = logs.filter((l) => l.cardId === cardId && !l.isPractice)
  return {
    answers: mine.length,
    correct: mine.filter((l) => l.correct).length,
    lastAnsweredAt: mine.map((l) => l.answeredAt).sort().at(-1),
  }
}

/** Whole days since the last answer; null if never studied. */
export function daysSinceStudy(logs: readonly ReviewLog[], now: Date): number | null {
  const last = logs.map((l) => l.answeredAt).sort().at(-1)
  if (!last) return null
  const a = dayOf(new Date(last))
  let n = 0
  for (let d = dayOf(now); compareDays(d, a) > 0 && n < 3660; d = addDays(d, -1)) n++
  return n
}
