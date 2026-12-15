// Builds the facts a reminder can mention from the learner's own progress.

import { hanzi, type Lesson, type Script } from './content'
import { newWords } from './practice'
import { dayOf } from './calendarDay'
import { dueCards } from './leitner'
import { activeCards, daysSinceStudy, streak, studyDays } from './stats'
import type { LearningCard, ReviewLog } from './backup'
import type { ReminderContext, ReminderWord } from '../data/reminders'

export function reminderContext(
  lesson: Lesson,
  cards: readonly LearningCard[],
  logs: readonly ReviewLog[],
  opts: { script: Script; dailyNewLimit: number },
  now: Date,
  random: () => number = Math.random,
): ReminderContext {
  const word = (id: string | undefined): ReminderWord | undefined => {
    const w = id ? lesson.words.find((x) => x.id === id) : undefined
    return w ? { hanzi: hanzi(w, opts.script), pinyin: w.pinyin, ja: w.ja } : undefined
  }
  const pick = <T>(xs: readonly T[]) => (xs.length ? xs[Math.floor(random() * xs.length)] : undefined)
  const due = dueCards(cards, now, random)
  const since = now.getTime() - 7 * 86_400_000
  const wrong = [...new Set(logs.filter((l) => !l.correct && Date.parse(l.answeredAt) >= since).map((l) => l.wordId))]
  const almost = activeCards(cards).filter((c) => c.box === 6)
  const introduced = new Set(cards.map((c) => c.wordId))
  const today = dayOf(now)
  const introducedToday = new Set(cards.filter((c) => c.createdDay === today).map((c) => c.wordId)).size
  return {
    due: due.length,
    dueWord: word(due[0]?.wordId),
    wrongWord: word(pick(wrong)),
    levelUpWord: word(pick(almost)?.wordId),
    streak: streak(studyDays(logs), now).days,
    daysAway: daysSinceStudy(logs, now),
    newLeft: newWords(lesson.words.map((w) => w.id), introduced, introducedToday, opts.dailyNewLimit).length,
    learned: introduced.size,
    total: lesson.words.length,
  }
}
