import { describe, expect, it } from 'vitest'
import { addDays, dayOf } from '../../src/core/calendarDay'
import { cardHistory, daysSinceStudy, forecast, heatmap, retention, streak, studyDays, todayCounts } from '../../src/core/stats'
import { dueCards } from '../../src/core/leitner'
import type { LearningCard, ReviewLog } from '../../src/core/backup'

const now = new Date('2026-12-15T20:00:00')
const today = dayOf(now)
const at = (daysAgo: number, hour = 12) => {
  const d = new Date(now)
  d.setDate(d.getDate() - daysAgo)
  d.setHours(hour, 0, 0, 0)
  return d.toISOString()
}
const log = (daysAgo: number, patch: Partial<ReviewLog> = {}): ReviewLog => ({
  cardId: 'L05-W01|zhToJa',
  wordId: 'L05-W01',
  skill: 'zhToJa',
  correct: true,
  isPractice: false,
  mode: 'review',
  boxBefore: 2,
  boxAfter: 3,
  answeredAt: at(daysAgo),
  ...patch,
})
const card = (id: string, dueIn: number, patch: Partial<LearningCard> = {}): LearningCard => ({
  id: `${id}|zhToJa`,
  wordId: id,
  skill: 'zhToJa',
  box: 2,
  dueDay: addDays(today, dueIn),
  createdDay: addDays(today, -10),
  ...patch,
})
const days = (...ago: number[]) => studyDays(ago.map((a) => log(a)))

describe('forgiving streak', () => {
  it('counts consecutive study days, today included', () => {
    expect(streak(days(0, 1, 2), now)).toEqual({ days: 3, studiedToday: true, restedOneDay: false })
  })
  it('today not studied yet does not break it', () => {
    expect(streak(days(1, 2), now)).toMatchObject({ days: 2, studiedToday: false })
  })
  it('one day off is forgiven; days off are not counted', () => {
    expect(streak(days(0, 2, 3), now)).toEqual({ days: 3, studiedToday: true, restedOneDay: true })
    expect(streak(days(2, 3), now)).toMatchObject({ days: 2, restedOneDay: true })
  })
  it('two days off in a row end it', () => {
    expect(streak(days(0, 3, 4), now).days).toBe(1)
    expect(streak(days(3, 4), now).days).toBe(0)
    expect(streak(new Set(), now).days).toBe(0)
  })
})

describe('today and the next 7 days', () => {
  const cards = [
    card('L05-W01', -2),
    card('L05-W02', 0),
    card('L05-W03', 0, { lastAnsweredDay: today }), // answered today: not left
    card('L05-W04', 1),
    card('L05-W05', 1),
    card('L05-W06', 6),
    card('L05-W07', 9), // beyond the week
    card('L05-W08', 0, { suspended: true }), // resting
  ]
  it('forecast: day 0 is what is left today', () => {
    expect(forecast(cards, now).map((d) => d.count)).toEqual([2, 2, 0, 0, 0, 0, 1])
    expect(forecast(cards, now)[1].day).toBe(addDays(today, 1))
  })
  it('suspended cards are never due', () => {
    expect(dueCards(cards, now).map((c) => c.wordId).sort()).toEqual(['L05-W01', 'L05-W02'])
  })
  it('today counts first attempts only', () => {
    const logs = [log(0), log(0, { correct: false }), log(0, { isPractice: true }), log(1)]
    expect(todayCounts(cards, logs, now)).toEqual({ due: 2, answered: 2, correct: 1, newWords: 0 })
  })
})

describe('retention, heatmap, card history', () => {
  it('retention needs 5 review answers', () => {
    expect(retention([log(1), log(2)], now)).toBeNull()
    const logs = [log(1), log(2), log(3), log(4, { correct: false }), log(5), log(40, { correct: false }), log(1, { mode: 'learn', correct: false })]
    expect(retention(logs, now)).toBe(80)
  })
  it('heatmap ends today, oldest first', () => {
    const h = heatmap([log(0), log(0), log(3)], now, 2)
    expect(h).toHaveLength(14)
    expect(h.at(-1)).toEqual({ day: today, count: 2 })
    expect(h.at(-4)).toEqual({ day: addDays(today, -3), count: 1 })
  })
  it('card history and days away', () => {
    const logs = [log(3), log(1, { correct: false }), log(1, { isPractice: true }), log(2, { cardId: 'other' })]
    expect(cardHistory(logs, 'L05-W01|zhToJa')).toEqual({ answers: 2, correct: 1, lastAnsweredAt: at(1) })
    expect(daysSinceStudy(logs, now)).toBe(1)
    expect(daysSinceStudy([], now)).toBeNull()
  })
})
