// Slideshow (自動再生): the word cards play by themselves, one step at a
// time: the Chinese word, its Japanese meaning, the Chinese example and
// the example's meaning, each read aloud, then the next word.
//
// Passive listening only: nothing here touches Leitner boxes or review logs.
// No DOM here, so the order and timing can be tested in Node.

import { dayOf } from './calendarDay'
import { exampleClipId, japaneseClipId, japaneseSpeech, wordClipId } from './audio'
import { isDue, shuffled } from './leitner'
import type { LearningCard, ReviewLog } from './backup'
import type { Lesson, Word } from './content'

export type SlideFace = 'word-zh' | 'word-ja' | 'ex-zh' | 'ex-ja'

/** One sound in a step. */
export interface AudioCue {
  clipId: string
  /** Read by the device voice when there is no clip. */
  text: string
  lang: 'zh' | 'ja'
  slow?: boolean
}

/** What is on screen at one moment, and what is read aloud for it. */
export interface Step {
  wordId: string
  face: SlideFace
  audio: AudioCue[]
}

export type PauseSeconds = 1 | 2 | 3 | 5
export type SlideRange = 'all' | 'new' | 'due' | 'wrong'
export type SleepMinutes = 0 | 5 | 10 | 15

export interface SlideshowPrefs {
  /** Silence after each step: time to repeat it aloud (shadowing). */
  pause: PauseSeconds
  /** After the normal Chinese clip, play the slow one too. */
  slowRepeat: boolean
  /** Times each word's whole sequence plays. */
  repeat: 1 | 2 | 3
  /** zhToJa: Chinese first, then the meaning. jaToZh: meaning first. */
  direction: 'zhToJa' | 'jaToZh'
  range: SlideRange
  pinyin: boolean
  shuffle: boolean
  /** Stop after this many minutes; 0 = off. */
  sleep: SleepMinutes
  /** くりかえし: after the last word, start again from the first. */
  loop: boolean
}

export const DEFAULT_PREFS: SlideshowPrefs = {
  pause: 2,
  slowRepeat: false,
  repeat: 1,
  direction: 'zhToJa',
  range: 'all',
  pinyin: true,
  shuffle: false,
  sleep: 0,
  loop: false,
}

const oneOf = <T>(v: unknown, allowed: readonly T[], fallback: T): T => (allowed.includes(v as T) ? (v as T) : fallback)

/** Reads saved prefs; anything unknown falls back to the default. */
export function parsePrefs(raw: unknown): SlideshowPrefs {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  const d = DEFAULT_PREFS
  return {
    pause: oneOf(r.pause, [1, 2, 3, 5] as const, d.pause),
    slowRepeat: typeof r.slowRepeat === 'boolean' ? r.slowRepeat : d.slowRepeat,
    repeat: oneOf(r.repeat, [1, 2, 3] as const, d.repeat),
    direction: oneOf(r.direction, ['zhToJa', 'jaToZh'] as const, d.direction),
    range: oneOf(r.range, ['all', 'new', 'due', 'wrong'] as const, d.range),
    pinyin: typeof r.pinyin === 'boolean' ? r.pinyin : d.pinyin,
    shuffle: typeof r.shuffle === 'boolean' ? r.shuffle : d.shuffle,
    sleep: oneOf(r.sleep, [0, 5, 10, 15] as const, d.sleep),
    loop: typeof r.loop === 'boolean' ? r.loop : d.loop,
  }
}

/** The steps for one word, in play order, repeated prefs.repeat times. */
export function stepsForWord(word: Word, prefs: Pick<SlideshowPrefs, 'direction' | 'slowRepeat' | 'repeat'>): Step[] {
  const zh = (clipId: string, text: string): AudioCue[] => [
    { clipId, text, lang: 'zh' },
    ...(prefs.slowRepeat ? [{ clipId, text, lang: 'zh' as const, slow: true }] : []),
  ]
  const ja = (clipId: string, text: string): AudioCue[] => [{ clipId: japaneseClipId(clipId), text: japaneseSpeech(text), lang: 'ja' }]
  const wordZh: Step = { wordId: word.id, face: 'word-zh', audio: zh(wordClipId(word.id), word.simplified) }
  const wordJa: Step = { wordId: word.id, face: 'word-ja', audio: ja(wordClipId(word.id), word.ja) }
  const once: Step[] = prefs.direction === 'zhToJa' ? [wordZh, wordJa] : [wordJa, wordZh]
  if (word.example) {
    const exZh: Step = { wordId: word.id, face: 'ex-zh', audio: zh(exampleClipId(word.id), word.example.simplified) }
    const exJa: Step = { wordId: word.id, face: 'ex-ja', audio: ja(exampleClipId(word.id), word.example.ja) }
    once.push(...(prefs.direction === 'zhToJa' ? [exZh, exJa] : [exJa, exZh]))
  }
  return Array.from({ length: prefs.repeat }, () => once).flat()
}

const RECENT_DAYS = 7

/**
 * Words in the chosen range, in lesson order:
 * all = the whole lesson; new = words first learned today;
 * due = words with a card due today; wrong = words missed in the last 7 days.
 */
export function wordsInRange(lesson: Lesson, cards: readonly LearningCard[], logs: readonly ReviewLog[], range: SlideRange, now: Date): string[] {
  const order = lesson.words.map((w) => w.id)
  if (range === 'all') return order
  let ids: Set<string>
  if (range === 'new') {
    const today = dayOf(now)
    ids = new Set(cards.filter((c) => c.createdDay === today).map((c) => c.wordId))
  } else if (range === 'due') {
    ids = new Set(cards.filter((c) => isDue(c, now)).map((c) => c.wordId))
  } else {
    const since = now.getTime() - RECENT_DAYS * 86_400_000
    ids = new Set(logs.filter((l) => !l.correct && Date.parse(l.answeredAt) >= since).map((l) => l.wordId))
  }
  return order.filter((id) => ids.has(id))
}

/** The play order: lesson order, or shuffled. */
export function playlist(wordIds: readonly string[], shuffle: boolean, random: () => number = Math.random): string[] {
  return shuffle ? shuffled(wordIds, random) : wordIds.slice()
}

// ------------------------------------------------------------ runner

export interface RunnerIO {
  /** Show a step. dir: 1 = moved forward, -1 = moved back, 0 = same place. */
  show(step: Step, wordIndex: number, dir: 1 | -1 | 0): void
  /** Play one sound; resolves when it ends, fails or is cancelled. */
  play(cue: AudioCue): Promise<void>
  /** Stop any sound now (its play() promise resolves). */
  cancel(): void
  wait(ms: number): Promise<void>
  now(): number
  /** Playing / paused / finished changed. */
  onState(state: RunnerState): void
}

export interface RunnerState {
  playing: boolean
  wordIndex: number
  stepIndex: number
  total: number
  /** Why it stopped by itself, if it did. */
  ended?: 'done' | 'sleep'
}

/**
 * Plays words step by step. pause() and next()/prev() take effect at once:
 * a newer command cancels the running sound and wait (generation counter).
 */
export class SlideshowRunner {
  private wordIndex = 0
  private stepIndex = 0
  private playing = false
  private gen = 0
  private startedAt = 0
  private stepsCache = new Map<number, Step[]>()

  constructor(
    private readonly words: readonly Word[],
    private readonly prefs: SlideshowPrefs,
    private readonly io: RunnerIO,
  ) {}

  get state(): RunnerState {
    return { playing: this.playing, wordIndex: this.wordIndex, stepIndex: this.stepIndex, total: this.words.length }
  }

  private steps(i: number): Step[] {
    let s = this.stepsCache.get(i)
    if (!s) this.stepsCache.set(i, (s = stepsForWord(this.words[i], this.prefs)))
    return s
  }

  /** Moves to a word without showing or playing it (before the first paint). */
  seek(wordIndex: number) {
    if (this.playing || wordIndex < 0 || wordIndex >= this.words.length) return
    this.wordIndex = wordIndex
    this.stepIndex = 0
  }

  /** Shows the current step without playing (first paint). */
  showCurrent() {
    if (this.words.length) this.io.show(this.steps(this.wordIndex)[this.stepIndex], this.wordIndex, 0)
  }

  play() {
    if (!this.words.length || this.playing) return
    this.playing = true
    this.startedAt = this.io.now()
    this.emit()
    void this.loop(++this.gen, 0)
  }

  pause() {
    if (!this.playing) return
    this.playing = false
    this.gen++
    this.io.cancel()
    this.emit()
  }

  toggle() {
    if (this.playing) this.pause()
    else this.play()
  }

  next() {
    if (this.wordIndex + 1 < this.words.length) this.jump(this.wordIndex + 1, 1)
    else if (this.prefs.loop && this.words.length) this.jump(0, 1)
  }

  /** Back to the start of this word, or to the previous word when already there. */
  prev() {
    if (this.stepIndex > 0) this.jump(this.wordIndex, -1)
    else if (this.wordIndex > 0) this.jump(this.wordIndex - 1, -1)
  }

  /** Previous word from its first step (swipe right). */
  prevWord() {
    if (this.wordIndex > 0) this.jump(this.wordIndex - 1, -1)
  }

  stop() {
    this.playing = false
    this.gen++
    this.io.cancel()
  }

  private jump(wordIndex: number, dir: 1 | -1) {
    this.gen++
    this.io.cancel()
    this.wordIndex = wordIndex
    this.stepIndex = 0
    this.emit()
    if (this.playing) void this.loop(this.gen, dir)
    else this.io.show(this.steps(wordIndex)[0], wordIndex, dir)
  }

  private emit(ended?: RunnerState['ended']) {
    this.io.onState({ ...this.state, ...(ended ? { ended } : {}) })
  }

  private async loop(gen: number, firstDir: 1 | -1 | 0) {
    let dir = firstDir
    while (gen === this.gen && this.playing) {
      const step = this.steps(this.wordIndex)[this.stepIndex]
      this.io.show(step, this.wordIndex, dir)
      this.emit()
      for (const cue of step.audio) {
        await this.io.play(cue)
        if (gen !== this.gen) return
      }
      await this.io.wait(this.prefs.pause * 1000)
      if (gen !== this.gen) return
      // Advance.
      if (this.stepIndex + 1 < this.steps(this.wordIndex).length) {
        this.stepIndex++
        dir = 0
      } else if (this.wordIndex + 1 < this.words.length) {
        this.wordIndex++
        this.stepIndex = 0
        dir = 1
      } else if (this.prefs.loop) {
        // くりかえし: from the first word again, without stopping.
        this.wordIndex = 0
        this.stepIndex = 0
        dir = 1
      } else {
        this.playing = false
        this.emit('done')
        return
      }
      if (this.prefs.sleep && this.io.now() - this.startedAt >= this.prefs.sleep * 60_000) {
        this.playing = false
        this.io.show(this.steps(this.wordIndex)[this.stepIndex], this.wordIndex, dir)
        this.emit('sleep')
        return
      }
    }
  }
}
