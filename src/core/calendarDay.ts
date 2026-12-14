// Calendar dates without time or time zone, stored as "YYYY-MM-DD".
// Scheduling works on whole calendar days in the device time zone, so
// "due on the 6th" means the 6th even across DST changes.

export type DayString = string // "YYYY-MM-DD"

const pad = (n: number, w = 2) => String(n).padStart(w, '0')

/** Calendar day of `date` in the device (local) time zone. */
export function dayOf(date: Date): DayString {
  return `${pad(date.getFullYear(), 4)}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

export function parseDay(day: DayString): { y: number; m: number; d: number } {
  const [y, m, d] = day.split('-').map(Number)
  return { y, m, d }
}

/**
 * Moves a day by whole calendar days. Pure date arithmetic in UTC, so no
 * time zone or DST rule can shift the result.
 */
export function addDays(day: DayString, days: number): DayString {
  const { y, m, d } = parseDay(day)
  const t = new Date(Date.UTC(y, m - 1, d + days))
  return `${pad(t.getUTCFullYear(), 4)}-${pad(t.getUTCMonth() + 1)}-${pad(t.getUTCDate())}`
}

/** Negative if a < b, 0 if equal, positive if a > b. ISO strings sort as dates. */
export function compareDays(a: DayString, b: DayString): number {
  return a < b ? -1 : a > b ? 1 : 0
}

export function isValidDay(day: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return false
  const { y, m, d } = parseDay(day)
  return addDays(day, 0) === day && m >= 1 && m <= 12 && d >= 1 && y > 0
}
