// A daily calendar reminder (.ics) the learner can add to the iPhone
// Calendar: works without notifications permission or a server.

export interface IcsOptions {
  /** "HH:MM", local time. */
  time: string
  title: string
  description: string
  url: string
  /** First day, YYYY-MM-DD. */
  startDay: string
  /** IANA time zone, e.g. Asia/Tokyo; omitted = "floating" local time, the same clock time wherever the phone is. */
  timeZone?: string
  /** Stable id, so adding it again updates the same event. */
  uid: string
  now?: Date
}

/** Escapes text for an iCalendar TEXT value. */
export function icsText(s: string): string {
  return s.replace(/\\/g, '\\\\').replace(/;/g, '\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n')
}

/** Folds lines longer than 75 octets (RFC 5545 3.1). */
export function foldLine(line: string): string {
  const bytes = new TextEncoder()
  const out: string[] = []
  let cur = ''
  for (const ch of line) {
    const limit = out.length ? 74 : 75 // continuation lines start with a space
    if (bytes.encode(cur + ch).length > limit) {
      out.push(cur)
      cur = ch
    } else cur += ch
  }
  out.push(cur)
  return out.join('\r\n ')
}

const stamp = (d: Date) => d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '')

export function dailyReminderIcs(o: IcsOptions): string {
  const [hh, mm] = o.time.split(':').map((n) => n.padStart(2, '0'))
  const start = `${o.startDay.replace(/-/g, '')}T${hh}${mm}00`
  const endMin = (Number(hh) * 60 + Number(mm) + 10) % 1440
  const end = `${o.startDay.replace(/-/g, '')}T${String(Math.floor(endMin / 60)).padStart(2, '0')}${String(endMin % 60).padStart(2, '0')}00`
  const tz = o.timeZone ? `;TZID=${o.timeZone}` : ''
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//kotoba-bridge//reminder//JA',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    `UID:${o.uid}`,
    `DTSTAMP:${stamp(o.now ?? new Date())}`,
    `DTSTART${tz}:${start}`,
    // Near midnight the 10 minutes would cross into the next day; keep the end on the same day then.
    `DTEND${tz}:${endMin > Number(hh) * 60 + Number(mm) ? end : start}`,
    'RRULE:FREQ=DAILY',
    `SUMMARY:${icsText(o.title)}`,
    `DESCRIPTION:${icsText(`${o.description}\n${o.url}`)}`,
    `URL:${o.url}`,
    'TRANSP:TRANSPARENT',
    'BEGIN:VALARM',
    'ACTION:DISPLAY',
    `DESCRIPTION:${icsText(o.title)}`,
    'TRIGGER:PT0M',
    'END:VALARM',
    'END:VEVENT',
    'END:VCALENDAR',
  ]
  return lines.map(foldLine).join('\r\n') + '\r\n'
}

/** Reminder times offered in the app (every 30 minutes); one hosted .ics file each. */
export const REMINDER_TIMES = Array.from({ length: 48 }, (_, i) => `${String(Math.floor(i / 2)).padStart(2, '0')}:${i % 2 ? '30' : '00'}`)

export const icsFileName = (time: string) => `reminder-${time.replace(':', '')}.ics`

export const ICS_TITLE = 'ことばブリッジ：中国語の時間'
export const ICS_DESCRIPTION = 'そら先生より：今日の中国語、少しだけ やろう。復習は5分で終わるよ。'
