import { addDays, dayOf } from './calendarDay'
import { clampBox, intervalForBox, MAX_BOX, MIN_BOX, shuffled, type CardState } from './leitner'

/** Test direction. Each direction of a word is its own Leitner card. */
export type SkillType = 'zhToJa' | 'jaToZh'
export const SKILLS: readonly SkillType[] = ['zhToJa', 'jaToZh']

export const cardId = (wordId: string, skill: SkillType) => `${wordId}|${skill}`

// ---------------------------------------------------------------- matching

export type Side = 'chinese' | 'japanese'
export interface Tile {
  wordId: string
  side: Side
}
export const tileKey = (t: Tile) => `${t.side}:${t.wordId}`

export type MatchOutcome =
  | { kind: 'selected' }
  | { kind: 'deselected' }
  | { kind: 'matched'; wordId: string }
  | { kind: 'mismatched'; first: Tile; second: Tile }
  | { kind: 'ignored' }

/**
 * Pairing game: Chinese cards on the left, Japanese cards on the right.
 * Practice only: results never change Leitner boxes.
 */
export class MatchingGame {
  readonly left: Tile[]
  readonly right: Tile[]
  readonly matched = new Set<string>()
  selected: Tile | null = null
  mistakes = 0

  constructor(wordIds: string[], random: () => number = Math.random) {
    this.left = shuffled(wordIds.map((wordId) => ({ wordId, side: 'chinese' as const })), random)
    this.right = shuffled(wordIds.map((wordId) => ({ wordId, side: 'japanese' as const })), random)
  }

  get isComplete() {
    return this.matched.size === this.left.length
  }

  /** Tap a card. Either side may be tapped first. */
  tap(tile: Tile): MatchOutcome {
    if (this.matched.has(tile.wordId)) return { kind: 'ignored' }
    const first = this.selected
    if (!first) {
      this.selected = tile
      return { kind: 'selected' }
    }
    if (tileKey(first) === tileKey(tile)) {
      this.selected = null
      return { kind: 'deselected' }
    }
    if (first.side === tile.side) {
      this.selected = tile
      return { kind: 'selected' }
    }
    this.selected = null
    if (first.wordId === tile.wordId) {
      this.matched.add(tile.wordId)
      return { kind: 'matched', wordId: tile.wordId }
    }
    this.mistakes += 1
    return { kind: 'mismatched', first, second: tile }
  }
}

// ---------------------------------------------------------------- choice

export interface ChoiceQuestion {
  wordId: string
  skill: SkillType
  /** Word ids; rendered as Japanese (zhToJa) or Chinese (jaToZh). */
  options: string[]
}

/** Question with `optionCount` distinct options, one correct. */
export function makeQuestion(
  wordId: string,
  skill: SkillType,
  pool: readonly string[],
  optionCount = 4,
  random: () => number = Math.random,
  /** What the learner sees for an option: two options never look the same. */
  labelOf: (id: string) => string = (id) => id,
): ChoiceQuestion {
  const seen = new Set([labelOf(wordId)])
  const distractors = [...new Set(shuffled(pool, random))].filter((id) => {
    if (id === wordId) return false
    const label = labelOf(id)
    if (seen.has(label)) return false
    seen.add(label)
    return true
  })
  const options = shuffled([wordId, ...distractors.slice(0, Math.max(optionCount - 1, 0))], random)
  return { wordId, skill, options }
}

// ---------------------------------------------------------------- answer queue

export interface QueueEntry<T> {
  item: T
  /** True for a requeued retry. Retries never change Leitner boxes. */
  isPractice: boolean
}

/**
 * A round of questions. A wrong answer requeues the item at the end as
 * practice. Only first attempts count for scheduling.
 */
export class AnswerQueue<T> {
  readonly entries: QueueEntry<T>[]
  position = 0
  /** Items answered correctly at least once. Keyed by `key(item)`. */
  readonly passed = new Set<string>()
  /** Items whose first attempt was wrong. */
  readonly missedFirstTime = new Set<string>()
  private attempts = new Map<string, number>()

  constructor(
    items: T[],
    private key: (item: T) => string = (i) => String(i),
    readonly maxAttempts = 3,
  ) {
    this.entries = items.map((item) => ({ item, isPractice: false }))
  }

  get current(): QueueEntry<T> | undefined {
    return this.entries[this.position]
  }
  get isFinished() {
    return this.position >= this.entries.length
  }
  get scheduledCount() {
    return this.entries.filter((e) => !e.isPractice).length
  }
  /** Number of first-attempt entries already answered. */
  get scheduledAnswered() {
    return this.entries.slice(0, this.position).filter((e) => !e.isPractice).length
  }

  /** Records an answer for `current` and moves on. Returns the entry answered. */
  answer(correct: boolean): QueueEntry<T> | undefined {
    const entry = this.current
    if (!entry) return undefined
    this.position += 1
    const k = this.key(entry.item)
    const n = (this.attempts.get(k) ?? 0) + 1
    this.attempts.set(k, n)
    if (correct) {
      this.passed.add(k)
    } else {
      if (!entry.isPractice) this.missedFirstTime.add(k)
      if (n < this.maxAttempts) this.entries.push({ item: entry.item, isPractice: true })
    }
    return entry
  }

  /** Items taken back after a mis-tap: no box change, asked again tomorrow. */
  readonly skipped = new Set<string>()

  /** Moves past the current item without counting an answer (a mis-tap taken back). */
  skip(): void {
    const entry = this.current
    if (!entry) return
    this.position += 1
    this.skipped.add(this.key(entry.item))
  }
}

// ---------------------------------------------------------------- planning

/** Next words to introduce, in lesson order, honoring the daily limit. */
export function newWords(lessonOrder: readonly string[], introduced: Set<string>, introducedToday: number, dailyLimit: number): string[] {
  const room = Math.max(dailyLimit - introducedToday, 0)
  return lessonOrder.filter((id) => !introduced.has(id)).slice(0, room)
}

/** Count of cards per box, index 0 = box 1 ... index 6 = box 7. */
export function boxDistribution(boxes: readonly number[]): number[] {
  const counts = new Array(MAX_BOX).fill(0)
  for (const b of boxes) counts[clampBox(b) - 1] += 1
  return counts
}

/** Card created after passing the first test: Box 1, answered today, due after Box 1's interval. */
export function firstCard(id: string, now: Date): CardState {
  const today = dayOf(now)
  return { id, box: MIN_BOX, dueDay: addDays(today, intervalForBox(MIN_BOX)), lastAnsweredDay: today }
}
