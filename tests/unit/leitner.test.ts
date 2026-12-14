import { afterEach, describe, expect, it } from 'vitest'
import { addDays, dayOf, isValidDay } from '../../src/core/calendarDay'
import { seeded } from './seeded'
import { answer, dueCards, intervalForBox, isDue, newCard, type CardState } from '../../src/core/leitner'

// Ported from the Swift LeitnerSchedulerTests. Dates use the process time
// zone, set per test through TZ (Node applies a TZ change immediately).
const originalTZ = process.env.TZ
function zone(tz: string) {
  process.env.TZ = tz
}
afterEach(() => {
  process.env.TZ = originalTZ
})

/** Local time in the current TZ. */
const at = (y: number, m: number, d: number, h = 9, min = 0) => new Date(y, m - 1, d, h, min)

describe('promotion', () => {
  it('promotes box 1 through 7 with intervals 2,4,8,16,32,64', () => {
    zone('Asia/Tokyo')
    let now = at(2026, 1, 1)
    let card = newCard('a', now)
    expect(card).toMatchObject({ box: 1, dueDay: '2026-01-01' })
    for (const [box, gap] of [[2, 2], [3, 4], [4, 8], [5, 16], [6, 32], [7, 64]]) {
      const today = dayOf(now)
      card = answer(card, true, now)
      expect(card.box).toBe(box)
      expect(card.dueDay).toBe(addDays(today, gap))
      const [y, m, d] = card.dueDay.split('-').map(Number)
      now = at(y, m, d)
    }
  })

  it('has the interval table 1/2/4/8/16/32/64', () => {
    expect([1, 2, 3, 4, 5, 6, 7].map(intervalForBox)).toEqual([1, 2, 4, 8, 16, 32, 64])
  })

  it('caps at box 7', () => {
    zone('Asia/Tokyo')
    const now = at(2026, 3, 1)
    const next = answer({ id: 'a', box: 7, dueDay: '2026-03-01' }, true, now)
    expect(next.box).toBe(7)
    expect(next.dueDay).toBe('2026-05-04') // +64 days
  })
})

describe('wrong answers', () => {
  it('drops one box and is due the next calendar day', () => {
    zone('Asia/Tokyo')
    const next = answer({ id: 'a', box: 5, dueDay: '2026-03-01' }, false, at(2026, 3, 1, 23, 50))
    expect(next).toMatchObject({ box: 4, dueDay: '2026-03-02', lapsedFromBox: 5 })
  })

  it('stays in box 1', () => {
    zone('Asia/Tokyo')
    const now = at(2026, 3, 1)
    expect(answer(newCard('a', now), false, now)).toMatchObject({ box: 1, dueDay: '2026-03-02' })
  })

  it('a later correct answer restores the original box and interval', () => {
    zone('Asia/Tokyo')
    const lapsed = answer({ id: 'a', box: 5, dueDay: '2026-03-01' }, false, at(2026, 3, 1))
    expect(lapsed.box).toBe(4)
    const restored = answer(lapsed, true, at(2026, 3, 2))
    expect(restored.box).toBe(5)
    expect(restored.lapsedFromBox).toBeUndefined()
    expect(restored.dueDay).toBe('2026-03-18') // +16 days
    expect(answer(restored, true, at(2026, 3, 18)).box).toBe(6)
  })

  it('repeated misses restore the first original box', () => {
    zone('Asia/Tokyo')
    let card: CardState = { id: 'a', box: 4, dueDay: '2026-03-01' }
    card = answer(card, false, at(2026, 3, 1))
    card = answer(card, false, at(2026, 3, 2))
    expect(card).toMatchObject({ box: 2, lapsedFromBox: 4 })
    card = answer(card, true, at(2026, 3, 3))
    expect(card).toMatchObject({ box: 4, dueDay: '2026-03-11' }) // +8 days
  })
})

describe('DST', () => {
  // Hobart DST starts 2026-10-04 02:00 -> 03:00 (that day has 23 hours).
  it('spring forward uses calendar days', () => {
    zone('Australia/Hobart')
    const lateNight = at(2026, 10, 3, 23, 30)
    const wrong = answer({ id: 'a', box: 1, dueDay: '2026-10-03' }, false, lateNight)
    expect(wrong.dueDay).toBe('2026-10-04')
    // A fixed 86 400 s would land on 10-05 and skip the 4th.
    expect(dayOf(new Date(lateNight.getTime() + 86_400_000))).toBe('2026-10-05')

    const promoted = answer({ id: 'b', box: 2, dueDay: '2026-10-02' }, true, at(2026, 10, 2, 23, 30))
    expect(promoted.dueDay).toBe('2026-10-06')
    expect(isDue(promoted, at(2026, 10, 5, 23, 59))).toBe(false)
    expect(isDue(promoted, at(2026, 10, 6, 0, 1))).toBe(true)
  })

  // New York DST ends 2026-11-01 02:00 -> 01:00 (that day has 25 hours).
  it('fall back uses calendar days', () => {
    zone('America/New_York')
    const early = at(2026, 11, 1, 0, 30)
    const wrong = answer({ id: 'a', box: 3, dueDay: '2026-11-01' }, false, early)
    expect(wrong.dueDay).toBe('2026-11-02')
    // A fixed 86 400 s would still be on 11-01 and be due again today.
    expect(dayOf(new Date(early.getTime() + 86_400_000))).toBe('2026-11-01')
    expect(isDue(wrong, at(2026, 11, 1, 23, 59))).toBe(false)
    expect(isDue(wrong, at(2026, 11, 2, 0, 0))).toBe(true)
  })
})

describe('due filtering', () => {
  it('excludes cards answered today and future cards', () => {
    zone('Asia/Tokyo')
    const now = at(2026, 3, 10, 20)
    const cards: CardState[] = [
      { id: 'dueToday', box: 1, dueDay: '2026-03-10' },
      { id: 'overdue', box: 1, dueDay: '2026-03-01' },
      { id: 'future', box: 1, dueDay: '2026-03-11' },
      { id: 'answeredToday', box: 1, dueDay: '2026-03-10', lastAnsweredDay: '2026-03-10' },
      { id: 'answeredYesterday', box: 1, dueDay: '2026-03-10', lastAnsweredDay: '2026-03-09' },
    ]
    expect(new Set(dueCards(cards, now).map((c) => c.id))).toEqual(new Set(['dueToday', 'overdue', 'answeredYesterday']))
  })

  it('a wrong answer today removes the card from today’s queue', () => {
    zone('Asia/Tokyo')
    const now = at(2026, 3, 10, 9)
    const card = answer(newCard('a', now), false, now)
    expect(dueCards([card], at(2026, 3, 10, 22))).toEqual([])
    expect(dueCards([card], at(2026, 3, 11, 7)).map((c) => c.id)).toEqual(['a'])
  })

  it('shuffles, reproducibly for a given seed', () => {
    zone('Asia/Tokyo')
    const now = at(2026, 3, 10)
    const cards = Array.from({ length: 20 }, (_, i) => ({ id: `c${i}`, box: 1, dueDay: '2026-03-10' }))
    const a = dueCards(cards, now, seeded(1)).map((c) => c.id)
    const b = dueCards(cards, now, seeded(2)).map((c) => c.id)
    expect(new Set(a)).toEqual(new Set(cards.map((c) => c.id)))
    expect(a).not.toEqual(cards.map((c) => c.id))
    expect(a).not.toEqual(b)
    expect(dueCards(cards, now, seeded(1)).map((c) => c.id)).toEqual(a)
  })
})

describe('overdue', () => {
  it('promotes only one box, interval counted from the answer day', () => {
    zone('Asia/Tokyo')
    const card: CardState = { id: 'a', box: 2, dueDay: '2026-01-01' }
    const now = at(2026, 7, 20)
    expect(isDue(card, now)).toBe(true)
    expect(answer(card, true, now)).toMatchObject({ box: 3, dueDay: '2026-07-24' })
  })

  it('drops only one box', () => {
    zone('Asia/Tokyo')
    expect(answer({ id: 'a', box: 6, dueDay: '2026-01-01' }, false, at(2026, 7, 20))).toMatchObject({ box: 5, dueDay: '2026-07-21' })
  })
})

describe('calendar days', () => {
  it('adds days across months, years and leap days', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01')
    expect(addDays('2028-02-28', 1)).toBe('2028-02-29')
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28')
    expect(addDays('2026-01-01', 64)).toBe('2026-03-06')
  })

  it('validates day strings', () => {
    expect(isValidDay('2026-12-14')).toBe(true)
    expect(isValidDay('2026-02-30')).toBe(false)
    expect(isValidDay('20261214')).toBe(false)
  })
})

