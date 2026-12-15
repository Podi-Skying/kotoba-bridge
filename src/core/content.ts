import lesson05 from '../content/lesson05.json'

export type Script = 'simplified' | 'traditional'

export interface Example {
  simplified: string
  traditional: string
  pinyin: string
  ja: string
  /** One pinyin syllable per hanzi (punctuation excluded), same for both scripts. */
  py: string[]
}

export interface Word extends Example {
  id: string
  example?: Example
}

export interface GrammarPattern extends Example {
  id: string
  examples: Example[]
}

export interface Lesson {
  lesson: number
  title: Example
  words: Word[]
  patterns: GrammarPattern[]
}

export const hanzi = (item: Pick<Example, 'simplified' | 'traditional'>, script: Script) =>
  script === 'simplified' ? item.simplified : item.traditional

const HAN = /\p{Script=Han}/u
export const isHan = (ch: string) => HAN.test(ch)

/** Pairs each character of the chosen script with its pinyin; punctuation gets ''. */
export function rubyPairs(item: Pick<Example, 'simplified' | 'traditional' | 'py'>, script: Script): [string, string][] {
  let i = 0
  return [...hanzi(item, script)].map((ch) => [ch, isHan(ch) ? (item.py[i++] ?? '') : ''])
}

export const LESSON_5: Lesson = lesson05 as Lesson

// Words outside the studied list that still have a page: hidden textbook
// words, and the learner's own cards (set from core/userWords).
let extra: readonly Word[] = []
export function registerWords(words: readonly Word[]) {
  extra = words
}

export function wordById(lesson: Lesson, id: string): Word {
  const w = lesson.words.find((x) => x.id === id) ?? extra.find((x) => x.id === id)
  if (!w) throw new Error(`Unknown word ${id}`)
  return w
}
