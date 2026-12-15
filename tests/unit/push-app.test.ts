import { describe, expect, it } from 'vitest'
import { pushSchedule } from '../../src/push/push'
import { LESSON_5 } from '../../src/core/content'
import { addDays, dayOf } from '../../src/core/calendarDay'
import type { LearningCard } from '../../src/core/backup'
import { parseRecord } from '../../worker/src/schedule'

const now = new Date('2026-12-15T09:00:00')
const today = dayOf(now)
const card = (wordId: string, dueIn: number, patch: Partial<LearningCard> = {}): LearningCard => ({
  id: `${wordId}|zhToJa`, wordId, skill: 'zhToJa', box: 2, dueDay: addDays(today, dueIn), createdDay: addDays(today, -9), ...patch,
})

describe('what the app sends to the push server', () => {
  const cards = [card('L05-W01', -1), card('L05-W02', 0), card('L05-W03', 0), card('L05-W04', 0), card('L05-W05', 2), card('L05-W06', 0, { suspended: true })]
  const days = pushSchedule(LESSON_5, cards, 'simplified', now)

  it('7 days of counts; today is what is left; up to 3 words with pinyin', () => {
    expect(days.map((d) => d.due)).toEqual([4, 0, 1, 0, 0, 0, 0])
    expect(days[0].day).toBe(today)
    expect(days[0].words).toHaveLength(3)
    expect(days[2].words).toEqual([{ h: '什么', p: 'shénme' }])
    for (const w of days.flatMap((d) => d.words)) expect(Object.keys(w).sort()).toEqual(['h', 'p'])
  })

  it('the server accepts exactly this shape', () => {
    const body = { sub: { endpoint: 'https://web.push.apple.com/x', keys: { p256dh: 'a', auth: 'b' } }, time: '19:00', tz: 'Asia/Tokyo', days }
    expect(typeof parseRecord(body)).toBe('object')
    expect(JSON.stringify(body)).not.toMatch(/@|ja"|meaning/)
  })
})
