// Keeps app.lesson in step with the learner's own cards and hidden cards,
// and does the add / edit / delete / hide actions.

import type { App } from './app'
import { LESSON_5, registerWords, type Word } from './core/content'
import { buildLesson, hiddenId, newCustomId, wordFromInput, type CustomWordInput, type CustomWordRecord, type UserWordRecord } from './core/userWords'
import { allUserWords, purgeWordProgress, putUserWord, setStudiedWords } from './store'
import { deleteRecording, getRecording } from './recordings/store'
import { deleteFromDrive } from './recordings/cloud'
import { refreshOwnVoices } from './recordings/voice'

let hidden: Word[] = []
let records: UserWordRecord[] = []

export const hiddenWords = () => hidden
export const customRecord = (id: string) => records.find((r): r is CustomWordRecord => r.kind === 'custom' && r.id === id)
export const isHidden = (wordId: string) => hidden.some((w) => w.id === wordId)

/** Reads the records and rebuilds the studied word list. */
export async function refreshLesson(app: App) {
  try {
    records = await allUserWords()
  } catch {
    records = []
  }
  const u = buildLesson(LESSON_5, records)
  app.lesson = u.lesson
  hidden = u.hidden
  registerWords(u.all)
  setStudiedWords(u.lesson.words.map((w) => w.id))
  // A delete whose clean-up did not run (the app was closed within the undo time).
  for (const r of records) if (r.kind === 'custom' && r.deleted && !pending.has(r.id)) void purge(r.id)
}

export async function addCustom(app: App, input: CustomWordInput, learnFirst: boolean, now = new Date()): Promise<string> {
  const id = newCustomId()
  const rec: CustomWordRecord = { kind: 'custom', id, createdAt: now.toISOString(), updatedAt: now.toISOString(), word: wordFromInput(input) }
  if (learnFirst) rec.learnFirst = true
  await putUserWord(rec)
  await refreshLesson(app)
  return id
}

/** Editing keeps the learning record: the id and its cards stay. */
export async function updateCustom(app: App, id: string, input: CustomWordInput, now = new Date()) {
  const old = customRecord(id)
  if (!old) return
  await putUserWord({ ...old, updatedAt: now.toISOString(), word: wordFromInput(input) })
  await refreshLesson(app)
}

const pending = new Map<string, ReturnType<typeof setTimeout>>()
export const UNDO_MS = 5000

/**
 * Deletes one of the learner's cards. The card leaves the lists at once;
 * its learning record and recordings are removed after the undo time.
 * Returns the undo.
 */
export async function deleteCustom(app: App, id: string, now = new Date()): Promise<() => Promise<void>> {
  const old = customRecord(id)
  if (!old) return async () => {}
  await putUserWord({ kind: 'custom', id, createdAt: old.createdAt, updatedAt: now.toISOString(), deleted: true })
  // Not in refreshLesson's clean-up while the undo is open.
  pending.set(id, setTimeout(() => {
    pending.delete(id)
    void purge(id)
  }, UNDO_MS))
  await refreshLesson(app)
  return async () => {
    const t = pending.get(id)
    if (t === undefined) return
    clearTimeout(t)
    pending.delete(id)
    await putUserWord({ ...old, updatedAt: new Date().toISOString() })
    await refreshLesson(app)
  }
}

async function purge(id: string) {
  await purgeWordProgress(id).catch(() => {})
  for (const kind of ['word', 'sentence'] as const) {
    const r = await getRecording(id, kind).catch(() => undefined)
    if (!r) continue
    await deleteRecording(id, kind).catch(() => {})
    if (r.driveFileId) await deleteFromDrive(r.driveFileId, id, kind).catch(() => {})
  }
  void refreshOwnVoices()
}

/** Hides a textbook card (or brings it back). Its learning record stays. */
export async function setHidden(app: App, wordId: string, hide: boolean, now = new Date()) {
  await putUserWord({ kind: 'hidden', id: hiddenId(wordId), wordId, hidden: hide, updatedAt: now.toISOString() })
  await refreshLesson(app)
}
