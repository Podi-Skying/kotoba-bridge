import { openDB, type DBSchema, type IDBPDatabase } from 'idb'
import { addDays, dayOf } from './core/calendarDay'
import { answer, dueCards } from './core/leitner'
import { cardId, firstCard, newWords, SKILLS, type SkillType } from './core/practice'
import type { Lesson } from './core/content'
import {
  DEFAULT_SETTINGS,
  makeBackup,
  type Backup,
  type LearningCard,
  type ReviewLog,
  type Settings,
} from './core/backup'
import { logKey } from './sync/merge'

// Progress lives in IndexedDB on this device (and, after Google sign-in,
// also in the learner's own Google Drive: see sync/). Lesson content is
// read-only JSON bundled with the app.

interface KotobaDB extends DBSchema {
  cards: { key: string; value: LearningCard }
  logs: { key: number; value: ReviewLog }
  settings: { key: string; value: Settings }
}

let dbPromise: Promise<IDBPDatabase<KotobaDB>> | null = null

// Tells the sync that progress changed here, so it can upload soon.
const changeListeners = new Set<() => void>()
export function onLocalChange(fn: () => void) {
  changeListeners.add(fn)
}
const changed = () => changeListeners.forEach((fn) => fn())
const newId = () =>
  typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`

function db() {
  dbPromise ??= openDB<KotobaDB>('kotoba-bridge', 1, {
    upgrade(d) {
      d.createObjectStore('cards', { keyPath: 'id' })
      d.createObjectStore('logs', { autoIncrement: true })
      d.createObjectStore('settings')
    },
  })
  return dbPromise
}

/** Asks the browser not to evict our data. Safe to call more than once. */
export async function requestPersistence(): Promise<boolean> {
  try {
    if (navigator.storage?.persisted && (await navigator.storage.persisted())) return true
    return (await navigator.storage?.persist?.()) ?? false
  } catch {
    return false
  }
}

export async function getSettings(): Promise<Settings> {
  return { ...DEFAULT_SETTINGS, ...((await (await db()).get('settings', 'main')) ?? {}) }
}

export async function saveSettings(s: Settings, now = new Date()) {
  s.updatedAt = now.toISOString()
  await (await db()).put('settings', s, 'main')
  changed()
}

export async function allCards(): Promise<LearningCard[]> {
  return (await db()).getAll('cards')
}

export async function allLogs(): Promise<ReviewLog[]> {
  return (await db()).getAll('logs')
}

async function log(entry: Omit<ReviewLog, 'answeredAt'>, now: Date) {
  await (await db()).add('logs', { ...entry, id: newId(), answeredAt: now.toISOString() })
  changed()
}

export async function dueToday(now = new Date()): Promise<LearningCard[]> {
  return dueCards(await allCards(), now)
}

export interface HomeStats {
  due: number
  newIds: string[]
  introducedToday: number
  learnedWords: number
  boxes: LearningCard[]
}

export async function homeStats(lesson: Lesson, settings: Settings, now = new Date()): Promise<HomeStats> {
  const cards = await allCards()
  const today = dayOf(now)
  const introduced = new Set(cards.map((c) => c.wordId))
  const introducedToday = new Set(cards.filter((c) => c.createdDay === today).map((c) => c.wordId)).size
  return {
    due: dueCards(cards, now).length,
    newIds: newWords(lesson.words.map((w) => w.id), introduced, introducedToday, settings.dailyNewLimit),
    introducedToday,
    learnedWords: introduced.size,
    boxes: cards,
  }
}

/** A new word passed its first test in one direction: create the Box 1 card. */
export async function passFirstTest(wordId: string, skill: SkillType, now = new Date()) {
  const d = await db()
  const id = cardId(wordId, skill)
  await log({ cardId: id, wordId, skill, correct: true, isPractice: false, mode: 'learn', boxBefore: 0, boxAfter: 1 }, now)
  if (await d.get('cards', id)) return
  await d.put('cards', { ...firstCard(id, now), wordId, skill, createdDay: dayOf(now), updatedAt: now.toISOString() })
  changed()
}

export async function logLearnMiss(wordId: string, skill: SkillType, isPractice: boolean, now = new Date()) {
  await log({ cardId: cardId(wordId, skill), wordId, skill, correct: false, isPractice, mode: 'learn', boxBefore: 0, boxAfter: 0 }, now)
}

/** Review answer. Only first attempts change the box. */
export async function answerReview(card: LearningCard, correct: boolean, isPractice: boolean, now = new Date()) {
  const d = await db()
  const current = (await d.get('cards', card.id)) ?? card
  let next = current
  if (!isPractice) {
    next = { ...current, ...answer(current, correct, now), updatedAt: now.toISOString() }
    if (correct) delete next.lapsedFromBox
    await d.put('cards', next)
  }
  await log(
    { cardId: card.id, wordId: card.wordId, skill: card.skill, correct, isPractice, mode: 'review', boxBefore: current.box, boxAfter: next.box },
    now,
  )
}

/**
 * A mis-tap taken back: no answer is logged and the box stays. The card
 * comes back tomorrow, so the answer just seen cannot move it up today.
 */
export async function postponeCard(card: LearningCard, now = new Date()) {
  const d = await db()
  const current = (await d.get('cards', card.id)) ?? card
  const today = dayOf(now)
  await d.put('cards', { ...current, dueDay: addDays(today, 1), lastAnsweredDay: today, updatedAt: now.toISOString() })
  changed()
}

/** Rests a card (Anki's "suspend") or wakes it up. A woken card is due again today if it was due. */
export async function setSuspended(id: string, suspended: boolean, now = new Date()) {
  const d = await db()
  const card = await d.get('cards', id)
  if (!card) return
  const next: LearningCard = { ...card, updatedAt: now.toISOString() }
  if (suspended) next.suspended = true
  else delete next.suspended
  await d.put('cards', next)
  changed()
}

export async function exportBackup(): Promise<Backup> {
  const d = await db()
  return makeBackup(await d.getAll('cards'), await d.getAll('logs'), await getSettings())
}

/** Replaces all progress with the backup's contents. */
export async function importBackup(b: Backup) {
  const d = await db()
  const tx = d.transaction(['cards', 'logs', 'settings'], 'readwrite')
  await tx.objectStore('cards').clear()
  await tx.objectStore('logs').clear()
  for (const c of b.cards) await tx.objectStore('cards').put(c)
  for (const l of b.logs) await tx.objectStore('logs').add(l)
  await tx.objectStore('settings').put(b.settings, 'main')
  await tx.done
  replaceListeners.forEach((fn) => fn())
}

// A restore replaces everything: the next sync uploads this device's copy
// instead of merging the old cloud copy back in.
const replaceListeners = new Set<() => void>()
export function onRestore(fn: () => void) {
  replaceListeners.add(fn)
}

/** Writes the merged copy from a sync: changed cards, answers not seen here yet, and the settings. */
export async function applySync(cards: LearningCard[], logs: ReviewLog[], settings: Settings) {
  const d = await db()
  const tx = d.transaction(['cards', 'logs', 'settings'], 'readwrite')
  const cardStore = tx.objectStore('cards')
  for (const c of cards) {
    const mine = await cardStore.get(c.id)
    if (!mine || JSON.stringify(mine) !== JSON.stringify(c)) await cardStore.put(c)
  }
  const logStore = tx.objectStore('logs')
  const have = new Set((await logStore.getAll()).map(logKey))
  for (const l of logs) if (!have.has(logKey(l))) await logStore.add(l)
  await tx.objectStore('settings').put(settings, 'main')
  await tx.done
}

/** Demo data for tests and screenshots: first 6 words, both directions, 4 cards due today. */
export async function seedDemo(lesson: Lesson, now = new Date()) {
  const d = await db()
  const today = dayOf(now)
  for (const [i, w] of lesson.words.slice(0, 6).entries()) {
    for (const skill of SKILLS) {
      await d.put('cards', {
        id: cardId(w.id, skill),
        wordId: w.id,
        skill,
        box: Math.min(i + 1, 7),
        dueDay: i < 2 ? today : addDays(today, i),
        lastAnsweredDay: addDays(today, -2),
        createdDay: addDays(today, -3),
      })
    }
  }
}
