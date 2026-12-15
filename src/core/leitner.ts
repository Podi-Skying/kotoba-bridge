import { addDays, compareDays, dayOf, type DayString } from './calendarDay'

// Seven-box Leitner scheduler.
// - Box intervals are 1, 2, 4, 8, 16, 32, 64 days.
// - Correct: move up one box (max 7), due after the new box's interval.
// - Wrong: move down one box (min 1), due the next calendar day. The box held
//   before the lapse is remembered.
// - Correct after a lapse: return to the remembered box and its interval.
// - Due dates are calendar days in the device time zone, never fixed seconds.
// - An overdue card still moves at most one box per answer.

export const MIN_BOX = 1
export const MAX_BOX = 7
export const INTERVALS = [1, 2, 4, 8, 16, 32, 64] as const

export interface CardState {
  id: string
  box: number
  dueDay: DayString
  lastAnsweredDay?: DayString
  /** Box before the current lapse; cleared by the next correct answer. */
  lapsedFromBox?: number
}

export const clampBox = (box: number) => Math.min(Math.max(Math.trunc(box), MIN_BOX), MAX_BOX)

export const intervalForBox = (box: number) => INTERVALS[clampBox(box) - 1]

/** A new card: box 1, due today. */
export function newCard(id: string, now: Date): CardState {
  return { id, box: MIN_BOX, dueDay: dayOf(now) }
}

/** Applies one answer and returns the updated state. */
export function answer(card: CardState, correct: boolean, now: Date): CardState {
  const today = dayOf(now)
  const box = clampBox(card.box)
  if (correct) {
    const nextBox = card.lapsedFromBox !== undefined ? clampBox(card.lapsedFromBox) : Math.min(box + 1, MAX_BOX)
    return { id: card.id, box: nextBox, dueDay: addDays(today, intervalForBox(nextBox)), lastAnsweredDay: today }
  }
  return {
    id: card.id,
    box: Math.max(box - 1, MIN_BOX),
    dueDay: addDays(today, 1),
    lastAnsweredDay: today,
    // Keep the first pre-lapse box across repeated misses.
    lapsedFromBox: card.lapsedFromBox ?? box,
  }
}

/** True if the card is due on or before today. */
export function isDue(card: CardState, now: Date): boolean {
  return compareDays(card.dueDay, dayOf(now)) <= 0
}

/** Fisher–Yates shuffle with an injectable random source in [0, 1). */
export function shuffled<T>(items: readonly T[], random: () => number = Math.random): T[] {
  const a = items.slice()
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1))
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  return a
}

/** Cards due today or earlier, excluding cards answered today and resting (suspended) cards, shuffled. */
export function dueCards<T extends CardState & { suspended?: boolean }>(cards: readonly T[], now: Date, random?: () => number): T[] {
  const today = dayOf(now)
  return shuffled(
    cards.filter((c) => !c.suspended && compareDays(c.dueDay, today) <= 0 && c.lastAnsweredDay !== today),
    random,
  )
}
