// The learner's own word cards (自分のカード) and hidden textbook cards
// (非表示). Pure, so it can be tested in Node.
//
// Both are kept as small records with their own id and updatedAt, so the
// Google Drive sync can merge them one by one (the newer copy wins). A
// deleted card stays as a tombstone ({ deleted: true }) so another device
// cannot bring it back. Textbook cards are never deleted, only hidden:
// their learning record stays.

import { isHan, type Example, type Lesson, type Word } from './content'

export interface CustomWordRecord {
  kind: 'custom'
  /** custom-<uuid> */
  id: string
  updatedAt: string
  createdAt: string
  deleted?: true
  /** Put at the front of the new words (「今日から学ぶ」). */
  learnFirst?: true
  word?: Omit<Word, 'id'>
}

export interface HiddenRecord {
  kind: 'hidden'
  /** hidden:<wordId> */
  id: string
  wordId: string
  hidden: boolean
  updatedAt: string
}

export type UserWordRecord = CustomWordRecord | HiddenRecord

export const isCustomId = (id: string) => id.startsWith('custom-')
export const hiddenId = (wordId: string) => `hidden:${wordId}`

export function newCustomId(): string {
  const uuid =
    typeof crypto !== 'undefined' && 'randomUUID' in crypto
      ? crypto.randomUUID()
      : `${Date.now().toString(16)}-${Math.random().toString(16).slice(2, 10)}`
  return `custom-${uuid}`
}

export const LIMITS = { hanzi: 12, ja: 40, sentence: 40, sentenceJa: 80 }

// ------------------------------------------------------------ pinyin

const TONE_MARKS: Record<string, string[]> = {
  a: ['ā', 'á', 'ǎ', 'à'],
  e: ['ē', 'é', 'ě', 'è'],
  i: ['ī', 'í', 'ǐ', 'ì'],
  o: ['ō', 'ó', 'ǒ', 'ò'],
  u: ['ū', 'ú', 'ǔ', 'ù'],
  ü: ['ǖ', 'ǘ', 'ǚ', 'ǜ'],
}

/** "ni3" → "nǐ", "lv4" → "lǜ", "ma5"/"ma" → "ma". Syllables that already have marks are kept. */
export function toneNumberToMark(syllable: string): string {
  const m = /^([a-zA-ZüÜvV:]+)([1-5])$/.exec(syllable)
  let s = (m ? m[1] : syllable).replace(/v|u:/g, 'ü').replace(/V|U:/g, 'Ü')
  if (!m) return s
  const tone = Number(m[2])
  if (tone === 5) return s
  const lower = s.toLowerCase()
  // Rule: a or e takes the mark; in "ou" the o; otherwise the last vowel.
  let at = lower.search(/[ae]/)
  if (at < 0) at = lower.indexOf('ou')
  if (at < 0) {
    for (let i = lower.length - 1; i >= 0; i--) {
      if ('iouü'.includes(lower[i])) {
        at = i
        break
      }
    }
  }
  if (at < 0) return s
  const v = lower[at]
  const marked = TONE_MARKS[v]?.[tone - 1]
  if (!marked) return s
  const out = s[at] === s[at].toUpperCase() && s[at] !== v ? marked.toUpperCase() : marked
  return s.slice(0, at) + out + s.slice(at + 1)
}

/** Splits typed pinyin into syllables: spaces, apostrophes or tone numbers separate them. */
export function splitPinyin(text: string): string[] {
  return text
    .trim()
    .replace(/([1-5])(?=[a-zA-ZüÜ])/g, '$1 ')
    .split(/[\s'’,.?!。，？！]+/)
    .filter(Boolean)
    .map(toneNumberToMark)
}

export const hanCount = (text: string) => [...text].filter(isHan).length

// ------------------------------------------------------------ the form

export interface CustomWordInput {
  simplified: string
  traditional: string
  pinyin: string
  ja: string
  exampleSimplified: string
  exampleTraditional: string
  examplePinyin: string
  exampleJa: string
}

export type InputField = keyof CustomWordInput

const clean = (s: string) => s.replace(/[<>]/g, '').replace(/\s+/g, ' ').trim()

/** Checks the form. Returns Japanese messages per field; empty when it can be saved. */
export function validateCustom(input: CustomWordInput): Partial<Record<InputField, string>> {
  const e: Partial<Record<InputField, string>> = {}
  const zh = clean(input.simplified)
  const n = hanCount(zh)
  if (!zh) e.simplified = '中国語を入れてください。'
  else if (!n) e.simplified = '漢字を入れてください。'
  else if ([...zh].length > LIMITS.hanzi) e.simplified = `${LIMITS.hanzi}文字までです。`
  const tr = clean(input.traditional)
  if (tr && hanCount(tr) !== n) e.traditional = '簡体字と同じ文字数にしてください。'
  if (!clean(input.ja)) e.ja = '日本語の意味を入れてください。'
  else if ([...clean(input.ja)].length > LIMITS.ja) e.ja = `${LIMITS.ja}文字までです。`
  const py = splitPinyin(input.pinyin)
  if (n && py.length !== n) e.pinyin = `ピンインを漢字の数（${n}つ）に合わせてください。いまは${py.length}つです。`

  const exZh = clean(input.exampleSimplified)
  const exJa = clean(input.exampleJa)
  if (exZh || exJa || clean(input.examplePinyin)) {
    const m = hanCount(exZh)
    if (!exZh) e.exampleSimplified = '例文を入れてください（例文なしなら、例文の欄をすべて空に）。'
    else if ([...exZh].length > LIMITS.sentence) e.exampleSimplified = `${LIMITS.sentence}文字までです。`
    else if (!m) e.exampleSimplified = '漢字を入れてください。'
    const exTr = clean(input.exampleTraditional)
    if (exTr && hanCount(exTr) !== m) e.exampleTraditional = '簡体字と同じ文字数にしてください。'
    if (!exJa) e.exampleJa = '例文の日本語を入れてください。'
    else if ([...exJa].length > LIMITS.sentenceJa) e.exampleJa = `${LIMITS.sentenceJa}文字までです。`
    const epy = splitPinyin(input.examplePinyin)
    if (m && epy.length !== m) e.examplePinyin = `ピンインを漢字の数（${m}つ）に合わせてください。いまは${epy.length}つです。`
  }
  return e
}

/** The stored word from a valid form. The traditional form defaults to the simplified one. */
export function wordFromInput(input: CustomWordInput): Omit<Word, 'id'> {
  const simplified = clean(input.simplified)
  const py = splitPinyin(input.pinyin)
  const word: Omit<Word, 'id'> = {
    simplified,
    traditional: clean(input.traditional) || simplified,
    pinyin: py.join(' '),
    py,
    ja: clean(input.ja),
  }
  const exZh = clean(input.exampleSimplified)
  if (exZh) {
    const epy = splitPinyin(input.examplePinyin)
    const ex: Example = { simplified: exZh, traditional: clean(input.exampleTraditional) || exZh, pinyin: epy.join(' '), py: epy, ja: clean(input.exampleJa) }
    word.example = ex
  }
  return word
}

export function inputFromWord(w: Omit<Word, 'id'>): CustomWordInput {
  return {
    simplified: w.simplified,
    traditional: w.traditional === w.simplified ? '' : w.traditional,
    pinyin: w.py.join(' '),
    ja: w.ja,
    exampleSimplified: w.example?.simplified ?? '',
    exampleTraditional: w.example && w.example.traditional !== w.example.simplified ? w.example.traditional : '',
    examplePinyin: w.example?.py.join(' ') ?? '',
    exampleJa: w.example?.ja ?? '',
  }
}

/** Another word with the same hanzi (built-in or custom), for a gentle warning. */
export function findDuplicate(words: readonly Word[], simplified: string, exceptId?: string): Word | undefined {
  const s = clean(simplified)
  return words.find((w) => w.id !== exceptId && (w.simplified === s || w.traditional === s))
}

// ------------------------------------------------------------ the lesson with them

export interface UserLesson {
  /** What the learner studies: textbook words that are not hidden, plus her own. */
  lesson: Lesson
  /** Hidden textbook words (for 非表示のカード). */
  hidden: Word[]
  /** Every word that has a page, visible or hidden. */
  all: Word[]
}

export function buildLesson(base: Lesson, records: readonly UserWordRecord[]): UserLesson {
  const hiddenIds = new Set(records.filter((r): r is HiddenRecord => r.kind === 'hidden' && r.hidden).map((r) => r.wordId))
  const custom = records
    .filter((r): r is CustomWordRecord => r.kind === 'custom' && !r.deleted && !!r.word)
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
    .map((r) => ({ word: { ...r.word!, id: r.id } as Word, first: !!r.learnFirst }))
  const builtIn = base.words.filter((w) => !hiddenIds.has(w.id))
  const words = [...custom.filter((c) => c.first).map((c) => c.word), ...builtIn, ...custom.filter((c) => !c.first).map((c) => c.word)]
  const hidden = base.words.filter((w) => hiddenIds.has(w.id))
  return { lesson: { ...base, words }, hidden, all: [...words, ...hidden] }
}

// ------------------------------------------------------------ sync and backup

/** Newer record wins, per id; a tombstone wins over an older live copy. */
export function mergeUserWords(local: readonly UserWordRecord[], remote: readonly UserWordRecord[]): UserWordRecord[] {
  const byId = new Map(local.map((r) => [r.id, r]))
  for (const r of remote) {
    const mine = byId.get(r.id)
    if (!mine || r.updatedAt > mine.updatedAt || (r.updatedAt === mine.updatedAt && r.kind === 'custom' && r.deleted)) byId.set(r.id, r)
  }
  return [...byId.values()].sort((a, b) => a.id.localeCompare(b.id))
}

const str = (v: unknown, max: number) => (typeof v === 'string' ? clean(v).slice(0, max) : '')

function parseExample(v: unknown, max: number, maxJa: number): Example | null {
  if (!v || typeof v !== 'object') return null
  const e = v as Record<string, unknown>
  const simplified = str(e.simplified, max)
  const py = Array.isArray(e.py) ? e.py.filter((x): x is string => typeof x === 'string').map((x) => str(x, 12)) : []
  if (!simplified || py.length !== hanCount(simplified)) return null
  return { simplified, traditional: str(e.traditional, max) || simplified, pinyin: py.join(' '), py, ja: str(e.ja, maxJa) }
}

/** Reads records from a backup file or the Drive copy; anything malformed is dropped. */
export function parseUserWords(raw: unknown): UserWordRecord[] {
  if (!Array.isArray(raw)) return []
  const out: UserWordRecord[] = []
  for (const r of raw as Record<string, unknown>[]) {
    if (!r || typeof r !== 'object' || typeof r.updatedAt !== 'string') continue
    if (r.kind === 'hidden' && typeof r.wordId === 'string' && /^[A-Za-z0-9-]+$/.test(r.wordId)) {
      out.push({ kind: 'hidden', id: hiddenId(r.wordId), wordId: r.wordId, hidden: r.hidden === true, updatedAt: r.updatedAt })
    } else if (r.kind === 'custom' && typeof r.id === 'string' && /^custom-[A-Za-z0-9-]+$/.test(r.id)) {
      const rec: CustomWordRecord = { kind: 'custom', id: r.id, updatedAt: r.updatedAt, createdAt: typeof r.createdAt === 'string' ? r.createdAt : r.updatedAt }
      if (r.deleted === true) rec.deleted = true
      else {
        const w = parseExample(r.word, LIMITS.hanzi, LIMITS.ja)
        if (!w) continue
        const example = parseExample((r.word as Record<string, unknown>).example, LIMITS.sentence, LIMITS.sentenceJa)
        rec.word = example ? { ...w, example } : w
        if (r.learnFirst === true) rec.learnFirst = true
      }
      out.push(rec)
    }
  }
  return out
}
