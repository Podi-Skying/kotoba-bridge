import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { dailyReminderIcs, foldLine, icsFileName, icsText, REMINDER_TIMES } from '../../src/core/ics'
import { parseReminderPrefs } from '../../src/core/reminderPrefs'
import { AnswerQueue } from '../../src/core/practice'

const base = { title: 'タイトル', description: '説明, です; 2行目', url: 'https://example.test/', startDay: '2026-12-15', uid: 'u@x', now: new Date('2026-12-15T00:00:00Z') }

describe('calendar reminder (.ics)', () => {
  it('daily event with an alarm at the chosen local time', () => {
    const ics = dailyReminderIcs({ ...base, time: '19:00' })
    expect(ics).toMatch(/^BEGIN:VCALENDAR\r\n/)
    expect(ics).toContain('DTSTART:20261215T190000\r\n')
    expect(ics).toContain('DTEND:20261215T191000\r\n')
    expect(ics).toContain('RRULE:FREQ=DAILY')
    expect(ics).toContain('BEGIN:VALARM\r\nACTION:DISPLAY')
    expect(ics).toContain('TRIGGER:PT0M')
    expect(ics.endsWith('END:VCALENDAR\r\n')).toBe(true)
  })
  it('a time zone can be fixed; late evening ends the same day', () => {
    const ics = dailyReminderIcs({ ...base, time: '23:55', timeZone: 'Asia/Tokyo' })
    expect(ics).toContain('DTSTART;TZID=Asia/Tokyo:20261215T235500')
    expect(ics).toContain('DTEND;TZID=Asia/Tokyo:20261215T235500')
  })
  it('escapes text and folds long lines at 75 bytes', () => {
    expect(icsText('a,b;c\\d\ne')).toBe('a\\,b\;c\\\\d\\ne')
    const long = 'DESCRIPTION:' + 'あ'.repeat(60)
    const folded = foldLine(long).split('\r\n ')
    expect(folded.length).toBeGreaterThan(1)
    for (const part of folded) expect(new TextEncoder().encode(part).length).toBeLessThanOrEqual(75)
    expect(folded.join('')).toBe(long)
  })
  it('a hosted file exists for every time offered', () => {
    expect(REMINDER_TIMES).toHaveLength(48)
    expect(REMINDER_TIMES[0]).toBe('00:00')
    expect(REMINDER_TIMES.at(-1)).toBe('23:30')
    for (const t of REMINDER_TIMES) {
      const file = readFileSync(new URL(`../../public/calendar/${icsFileName(t)}`, import.meta.url), 'utf8')
      expect(file).toContain(`DTSTART:20261215T${t.replace(':', '')}00`)
    }
  })
})

describe('reminder prefs', () => {
  it('defaults to on at 19:00 and rejects bad values', () => {
    expect(parseReminderPrefs(null)).toEqual({ on: true, time: '19:00', lastId: null })
    expect(parseReminderPrefs('{"on":false,"time":"25:00","lastId":3}')).toEqual({ on: false, time: '19:00', lastId: null })
    expect(parseReminderPrefs('{"time":"07:30","lastId":"due-1"}')).toEqual({ on: true, time: '07:30', lastId: 'due-1' })
    expect(parseReminderPrefs('not json').time).toBe('19:00')
  })
})

describe('taking back a mis-tap', () => {
  it('skip moves on without counting an answer or adding practice', () => {
    const q = new AnswerQueue(['a', 'b'])
    q.skip()
    expect(q.current?.item).toBe('b')
    expect(q.skipped.has('a')).toBe(true)
    expect(q.missedFirstTime.size).toBe(0)
    expect(q.entries).toHaveLength(2)
    q.answer(true)
    expect(q.isFinished).toBe(true)
  })
})
