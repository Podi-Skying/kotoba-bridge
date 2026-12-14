import lesson05 from '../content/lesson05.json'

export type Script = 'simplified' | 'traditional'

export interface Example {
  simplified: string
  traditional: string
  pinyin: string
  ja: string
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

export const LESSON_5: Lesson = lesson05 as Lesson

export function wordById(lesson: Lesson, id: string): Word {
  const w = lesson.words.find((x) => x.id === id)
  if (!w) throw new Error(`Unknown word ${id}`)
  return w
}
