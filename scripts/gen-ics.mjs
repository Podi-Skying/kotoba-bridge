// Writes public/calendar/reminder-HHMM.ics: one daily calendar reminder for
// each time the app offers. Hosted files open in iPhone Calendar directly.
// Run: node scripts/gen-ics.mjs
import { mkdirSync, writeFileSync } from 'node:fs'
import { dailyReminderIcs, icsFileName, ICS_DESCRIPTION, ICS_TITLE, REMINDER_TIMES } from '../src/core/ics.ts'

const APP_URL = 'https://podi-skying.github.io/kotoba-bridge/'
const dir = new URL('../public/calendar/', import.meta.url)
mkdirSync(dir, { recursive: true })
for (const time of REMINDER_TIMES) {
  const ics = dailyReminderIcs({
    time,
    title: ICS_TITLE,
    description: ICS_DESCRIPTION,
    url: APP_URL,
    startDay: '2026-12-15',
    // One uid for every time: adding a new time replaces the old event in Calendar.
    uid: 'daily-reminder@kotoba-bridge',
    now: new Date('2026-12-15T00:00:00Z'),
  })
  writeFileSync(new URL(icsFileName(time), dir), ics)
}
console.log(`wrote ${REMINDER_TIMES.length} files`)
