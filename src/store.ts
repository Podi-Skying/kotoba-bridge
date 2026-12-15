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
import type { UserWordRecord } from './core/userWords'

// Progress lives in IndexedDB on this device (and, after Google sign-in,
// also in the learner's own Google Drive: see sync/). Lesson content is
// read-only JSON bundled with the app.

interface KotobaDB extends DBSchema {
  cards: { key: string; value: LearningCard }
  logs: { key: number; value: ReviewLog }
  settings: { key: string; value: Settings }
  words: { key: string; value: UserWordRecord }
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
  dbPromise ??= openDB<KotobaDB>('kotoba-bridge', 2, {
    upgrade(d, oldVersion) {
      if (oldVersion < 1) {
        d.createObjectStore('cards', { keyPath: 'id' })
        d.createObjectStore('logs', { autoIncrement: true })
        d.createObjectStore('settings')
      }
      // Version 2: the learner's own cards and hidden textbook cards.
      if (oldVersion < 2) d.createObjectStore('words', { keyPath: 'id' })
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

// The words being studied (textbook words not hidden, plus the learner's
// own). Cards of hidden or deleted words stay stored but are left out of
// reviews and counts. null = every card (before the list is loaded).
let studied: Set<string> | null = null
export function setStudiedWords(ids: Iterable<string>) {
  studied = new Set(ids)
}

/** Cards of the words being studied. */
export async function studyCards(): Promise<LearningCard[]> {
  const cards = await allCards()
  return studied ? cards.filter((c) => studied!.has(c.wordId)) : cards
}

export async function dueToday(now = new Date()): Promise<LearningCard[]> {
  return dueCards(await studyCards(), now)
}

export interface HomeStats {
  due: number
  newIds: string[]
  introducedToday: number
  learnedWords: number
  boxes: LearningCard[]
}

export async function homeStats(lesson: Lesson, settings: Settings, now = new Date()): Promise<HomeStats> {
  const all = await allCards()
  const ids = new Set(lesson.words.map((w) => w.id))
  const cards = all.filter((c) => ids.has(c.wordId))
  const today = dayOf(now)
  const introduced = new Set(cards.map((c) => c.wordId))
  // Every word started today counts toward the daily limit, hidden or not.
  const introducedToday = new Set(all.filter((c) => c.createdDay === today).map((c) => c.wordId)).size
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
  return makeBackup(await d.getAll('cards'), await d.getAll('logs'), await getSettings(), new Date(), await d.getAll('words'))
}

// ------------------------------------------------------------ own cards (自分のカード) and hidden cards

export async function allUserWords(): Promise<UserWordRecord[]> {
  return (await db()).getAll('words')
}

export async function putUserWord(r: UserWordRecord) {
  await (await db()).put('words', r)
  changed()
}

/** Removes a word's learning cards and answers on this device (after a delete). */
export async function purgeWordProgress(wordId: string) {
  const d = await db()
  const tx = d.transaction(['cards', 'logs'], 'readwrite')
  for (const skill of SKILLS) await tx.objectStore('cards').delete(cardId(wordId, skill))
  let cursor = await tx.objectStore('logs').openCursor()
  while (cursor) {
    if (cursor.value.wordId === wordId) await cursor.delete()
    cursor = await cursor.continue()
  }
  await tx.done
  changed()
}

/** Replaces all progress with the backup's contents. */
export async function importBackup(b: Backup) {
  const d = await db()
  const tx = d.transaction(['cards', 'logs', 'settings', 'words'], 'readwrite')
  await tx.objectStore('cards').clear()
  await tx.objectStore('logs').clear()
  await tx.objectStore('words').clear()
  for (const c of b.cards) await tx.objectStore('cards').put(c)
  for (const l of b.logs) await tx.objectStore('logs').add(l)
  for (const w of b.words ?? []) await tx.objectStore('words').put(w)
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
export async function applySync(cards: LearningCard[], logs: ReviewLog[], settings: Settings, words: UserWordRecord[] = []) {
  const d = await db()
  const tx = d.transaction(['cards', 'logs', 'settings', 'words'], 'readwrite')
  const wordStore = tx.objectStore('words')
  for (const w of words) {
    const mine = await wordStore.get(w.id)
    if (!mine || JSON.stringify(mine) !== JSON.stringify(w)) await wordStore.put(w)
  }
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

/**
 * Stress data for tests and screenshots only (?demo=many): every textbook
 * word due today plus `extra` own words with long meanings, all due.
 */
export async function seedDemoMany(lesson: Lesson, extra: number, now = new Date()) {
  const d = await db()
  const today = dayOf(now)
  const words = ['图书馆', '中央公园', '国际机场', '火车站', '电影院', '大学']
  const glosses = ['としょかん', 'セントラルパーク', 'こくさいくうこう（インターナショナル・エアポート）', 'えき', 'えいがかん', 'だいがく']
  const pys = [['tú', 'shū', 'guǎn'], ['zhōng', 'yāng', 'gōng', 'yuán'], ['guó', 'jì', 'jī', 'chǎng'], ['huǒ', 'chē', 'zhàn'], ['diàn', 'yǐng', 'yuàn'], ['dà', 'xué']]
  const ids = lesson.words.map((w) => w.id)
  for (let i = 0; i < extra; i++) {
    const k = i % words.length
    const id = `custom-00000000-0000-4000-8000-${String(i).padStart(12, '0')}`
    const stamp = new Date(now.getTime() - 86_400_000 * 3).toISOString()
    await d.put('words', {
      kind: 'custom',
      id,
      createdAt: stamp,
      updatedAt: stamp,
      word: { simplified: words[k], traditional: words[k], pinyin: pys[k].join(' '), py: pys[k], ja: glosses[k] },
    })
    ids.push(id)
  }
  for (const [i, wordId] of ids.entries()) {
    for (const skill of SKILLS) {
      await d.put('cards', { id: cardId(wordId, skill), wordId, skill, box: (i % 6) + 1, dueDay: today, lastAnsweredDay: addDays(today, -2), createdDay: addDays(today, -3) })
    }
  }
}
