import { isValidDay } from './calendarDay'
import { clampBox, type CardState } from './leitner'
import type { Script } from './content'
import type { SkillType } from './practice'
import { parseUserWords, type UserWordRecord } from './userWords'

/** Progress card: Leitner state plus which word and direction it belongs to. */
export interface LearningCard extends CardState {
  wordId: string
  skill: SkillType
  /** Day the card was created (YYYY-MM-DD); used for the daily new-word limit. */
  createdDay: string
  /** When this card was last written (ISO). Google sync keeps the newer copy. */
  updatedAt?: string
  /** Resting: left out of reviews until the learner wakes it up (Anki's "suspend"). */
  suspended?: boolean
}

export interface ReviewLog {
  /** Unique id, so the same answer is never counted twice when devices sync. */
  id?: string
  cardId: string
  wordId: string
  skill: SkillType
  correct: boolean
  /** True for a requeued retry, which never changes boxes. */
  isPractice: boolean
  mode: 'learn' | 'review'
  boxBefore: number
  boxAfter: number
  answeredAt: string // ISO timestamp
}

export interface Settings {
  script: Script
  dailyNewLimit: number
  /** Cards in one review round (10, 20 or 30); more are offered with 「つづける」. */
  reviewRound: number
  audioAutoplay: boolean
  /** speechSynthesis voice URI, or '' for the default zh-CN voice. */
  voiceURI: string
  /** Short, quiet sounds for right and wrong answers. */
  sounds: boolean
  /** When the learner last changed a setting (ISO). Google sync keeps the newer settings. */
  updatedAt?: string
}

export const DEFAULT_SETTINGS: Settings = {
  script: 'simplified',
  dailyNewLimit: 5,
  reviewRound: 20,
  audioAutoplay: true,
  voiceURI: '',
  sounds: true,
}

export const BACKUP_FORMAT = 'kotoba-bridge-backup'
export const BACKUP_VERSION = 1

export interface Backup {
  format: typeof BACKUP_FORMAT
  version: number
  exportedAt: string
  cards: LearningCard[]
  logs: ReviewLog[]
  settings: Settings
  /** The learner's own cards and hidden textbook cards (older files have none). */
  words?: UserWordRecord[]
}

export function makeBackup(cards: LearningCard[], logs: ReviewLog[], settings: Settings, now = new Date(), words: UserWordRecord[] = []): Backup {
  return { format: BACKUP_FORMAT, version: BACKUP_VERSION, exportedAt: now.toISOString(), cards, logs, settings, words }
}

/** Validates an imported file. Throws an Error with a Japanese message on bad input. */
export function parseBackup(text: string): Backup {
  let data: unknown
  try {
    data = JSON.parse(text)
  } catch {
    throw new Error('ファイルを読み込めませんでした（JSONではありません）。')
  }
  const b = data as Partial<Backup>
  if (!b || b.format !== BACKUP_FORMAT) throw new Error('ことばブリッジのバックアップファイルではありません。')
  if (typeof b.version !== 'number' || b.version > BACKUP_VERSION) {
    throw new Error('新しいバージョンのバックアップです。アプリを更新してください。')
  }
  if (!Array.isArray(b.cards) || !Array.isArray(b.logs)) throw new Error('バックアップの中身が壊れています。')
  const skills = new Set(['zhToJa', 'jaToZh'])
  const cards = b.cards.map((c) => {
    if (typeof c.id !== 'string' || typeof c.wordId !== 'string' || !skills.has(c.skill) || !isValidDay(c.dueDay)) {
      throw new Error('バックアップの中身が壊れています。')
    }
    const card: LearningCard = {
      id: c.id,
      wordId: c.wordId,
      skill: c.skill,
      box: clampBox(Number(c.box) || 1),
      dueDay: c.dueDay,
      createdDay: isValidDay(c.createdDay) ? c.createdDay : c.dueDay,
    }
    if (c.lastAnsweredDay && isValidDay(c.lastAnsweredDay)) card.lastAnsweredDay = c.lastAnsweredDay
    if (c.lapsedFromBox !== undefined) card.lapsedFromBox = clampBox(Number(c.lapsedFromBox))
    if (typeof c.updatedAt === 'string') card.updatedAt = c.updatedAt
    if (c.suspended === true) card.suspended = true
    return card
  })
  const s = { ...DEFAULT_SETTINGS, ...(b.settings ?? {}) }
  const settings: Settings = {
    script: s.script === 'traditional' ? 'traditional' : 'simplified',
    dailyNewLimit: Math.min(Math.max(Math.trunc(Number(s.dailyNewLimit)) || 5, 1), 20),
    reviewRound: [10, 20, 30].includes(Number(s.reviewRound)) ? Number(s.reviewRound) : 20,
    audioAutoplay: s.audioAutoplay !== false,
    voiceURI: typeof s.voiceURI === 'string' ? s.voiceURI : '',
    sounds: s.sounds !== false,
  }
  if (typeof s.updatedAt === 'string') settings.updatedAt = s.updatedAt
  return {
    format: BACKUP_FORMAT,
    version: BACKUP_VERSION,
    exportedAt: String(b.exportedAt ?? ''),
    cards,
    logs: b.logs as ReviewLog[],
    settings,
    words: parseUserWords(b.words),
  }
}
