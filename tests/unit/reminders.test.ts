import { describe, expect, it } from 'vitest'
import { eligibleReminders, fillReminder, pickReminder, REMINDERS, type ReminderContext } from '../../src/data/reminders'
import { reminderContext } from '../../src/core/reminderContext'
import { LESSON_5 } from '../../src/core/content'
import { addDays, dayOf } from '../../src/core/calendarDay'
import type { LearningCard, ReviewLog } from '../../src/core/backup'
import { seeded } from './seeded'

const word = { hanzi: '学习', pinyin: 'xuéxí', ja: '勉強する' }
const full: ReminderContext = {
  due: 4,
  dueWord: word,
  wrongWord: { hanzi: '汉字', pinyin: 'Hànzì', ja: '漢字' },
  levelUpWord: { hanzi: '花儿', pinyin: 'huār', ja: '花' },
  streak: 5,
  daysAway: 3,
  newLeft: 2,
  learned: 12,
  total: 30,
}
const empty: ReminderContext = { due: 0, streak: 0, daysAway: null, newLeft: 0, learned: 0, total: 30 }

describe('reminder pool', () => {
  it('has at least 20 (here 30) messages with unique ids', () => {
    expect(REMINDERS.length).toBeGreaterThanOrEqual(30)
    expect(new Set(REMINDERS.map((t) => t.id)).size).toBe(REMINDERS.length)
  })

  it('templates are Japanese only: no Latin letters outside the slots', () => {
    for (const t of REMINDERS) expect(t.text.replace(/\{\w+\}/g, ''), t.id).not.toMatch(/[A-Za-z]/)
  })

  it('every template fills completely with real data: no empty or leftover slot', () => {
    for (const t of REMINDERS) {
      const s = fillReminder(t, full)
      expect(s, t.id).not.toMatch(/[{}]/)
      expect(s, t.id).not.toMatch(/「」|（）|undefined|NaN/)
      expect(s.length, t.id).toBeLessThanOrEqual(60)
    }
  })

  it('uses the right word for each kind of message', () => {
    const t = (id: string) => REMINDERS.find((x) => x.id === id)!
    expect(fillReminder(t('wrong-1'), full)).toContain('汉字')
    expect(fillReminder(t('level-1'), full)).toContain('花儿')
    expect(fillReminder(t('due-2'), full)).toBe('学习（xuéxí）が 待ってるよ。覚えてるか 確かめにおいで。')
  })

  it('with all data every template is eligible; with none only the general ones', () => {
    expect(eligibleReminders(full)).toHaveLength(REMINDERS.length)
    const general = eligibleReminders(empty)
    expect(general.length).toBeGreaterThanOrEqual(5)
    expect(general.every((t) => t.needs.length === 0)).toBe(true)
  })

  it('never shows the same message twice in a row', () => {
    const random = seeded(3)
    let last: string | null = null
    for (let i = 0; i < 300; i++) {
      const r = pickReminder(empty, last, random)
      expect(r.id).not.toBe(last)
      last = r.id
    }
  })

  it('a learner with due cards hears about her own words', () => {
    const random = seeded(11)
    const picks = Array.from({ length: 200 }, () => pickReminder(full, null, random))
    const personal = picks.filter((p) => !p.id.startsWith('any-')).length
    expect(personal / picks.length).toBeGreaterThan(0.75)
  })
})

describe('context from progress', () => {
  const now = new Date('2026-12-15T09:00:00')
  const today = dayOf(now)
  const card = (wordId: string, box: number, dueIn: number): LearningCard => ({
    id: `${wordId}|zhToJa`, wordId, skill: 'zhToJa', box, dueDay: addDays(today, dueIn), createdDay: addDays(today, -20),
  })
  const cards = [card('L05-W01', 2, 0), card('L05-W02', 6, 3), card('L05-W03', 3, 5)]
  const logs: ReviewLog[] = [
    { cardId: 'L05-W03|zhToJa', wordId: 'L05-W03', skill: 'zhToJa', correct: false, isPractice: false, mode: 'review', boxBefore: 4, boxAfter: 3, answeredAt: new Date(now.getTime() - 86_400_000).toISOString() },
  ]
  it('finds a due word, a missed word, a Box 6 word, streak and days away', () => {
    const ctx = reminderContext(LESSON_5, cards, logs, { script: 'traditional', dailyNewLimit: 5 }, now, seeded(1))
    expect(ctx).toMatchObject({
      due: 1,
      dueWord: { hanzi: '哪國人', pinyin: 'nǎ guó rén' },
      wrongWord: { hanzi: '來自' },
      levelUpWord: { hanzi: '美國人' },
      streak: 1,
      daysAway: 1,
      newLeft: 5,
      learned: 3,
      total: 30,
    })
  })
})
