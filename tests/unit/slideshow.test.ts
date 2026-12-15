import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { LESSON_5, wordById } from '../../src/core/content'
import { firstCard } from '../../src/core/practice'
import { addDays, dayOf } from '../../src/core/calendarDay'
import {
  DEFAULT_PREFS,
  parsePrefs,
  playlist,
  SlideshowRunner,
  stepsForWord,
  wordsInRange,
  type AudioCue,
  type RunnerState,
  type SlideshowPrefs,
  type Step,
} from '../../src/core/slideshow'
import type { LearningCard, ReviewLog } from '../../src/core/backup'
import { seeded } from './seeded'

const W27 = wordById(LESSON_5, 'L05-W27') // 学习, with an example

describe('steps for one word', () => {
  it('Chinese word, Japanese meaning, Chinese example, Japanese meaning', () => {
    const steps = stepsForWord(W27, DEFAULT_PREFS)
    expect(steps.map((s) => s.face)).toEqual(['word-zh', 'word-ja', 'ex-zh', 'ex-ja'])
    expect(steps.map((s) => s.audio.map((a) => `${a.lang}:${a.clipId}`))).toEqual([
      ['zh:L05-W27'],
      ['ja:L05-W27-ja'],
      ['zh:L05-W27-ex'],
      ['ja:L05-W27-ex-ja'],
    ])
  })

  it('Japanese first in 日→中 mode', () => {
    const steps = stepsForWord(W27, { ...DEFAULT_PREFS, direction: 'jaToZh' })
    expect(steps.map((s) => s.face)).toEqual(['word-ja', 'word-zh', 'ex-ja', 'ex-zh'])
  })

  it('adds the slow clip after the normal one, and repeats the word', () => {
    const steps = stepsForWord(W27, { ...DEFAULT_PREFS, slowRepeat: true, repeat: 2 })
    expect(steps).toHaveLength(8)
    expect(steps[0].audio).toEqual([
      { clipId: 'L05-W27', text: '学习', lang: 'zh' },
      { clipId: 'L05-W27', text: '学习', lang: 'zh', slow: true },
    ])
    expect(steps[1].audio).toHaveLength(1) // Japanese is never slowed
  })

  it('reads the Japanese without the 〜 and bracket marks', () => {
    const w = wordById(LESSON_5, 'L05-W03')
    expect(stepsForWord(w, DEFAULT_PREFS)[1].audio[0].text).toBe('から来る')
  })
})

describe('range and order', () => {
  const now = new Date('2026-12-15T10:00:00')
  const today = dayOf(now)
  const card = (wordId: string, patch: Partial<LearningCard> = {}): LearningCard => ({
    ...firstCard(`${wordId}|zhToJa`, now),
    wordId,
    skill: 'zhToJa',
    createdDay: addDays(today, -5),
    ...patch,
  })
  const cards = [
    card('L05-W05', { createdDay: today, dueDay: addDays(today, 1) }),
    card('L05-W02', { dueDay: today }),
    card('L05-W09', { dueDay: addDays(today, 3) }),
  ]
  const log = (wordId: string, correct: boolean, daysAgo: number): ReviewLog => ({
    cardId: `${wordId}|zhToJa`,
    wordId,
    skill: 'zhToJa',
    correct,
    isPractice: false,
    mode: 'review',
    boxBefore: 2,
    boxAfter: 1,
    answeredAt: new Date(now.getTime() - daysAgo * 86_400_000).toISOString(),
  })
  const logs = [log('L05-W09', false, 2), log('L05-W01', false, 10), log('L05-W02', true, 1)]

  it('all = whole lesson in order', () => {
    expect(wordsInRange(LESSON_5, cards, logs, 'all', now)).toEqual(LESSON_5.words.map((w) => w.id))
  })
  it('new = first learned today', () => {
    expect(wordsInRange(LESSON_5, cards, logs, 'new', now)).toEqual(['L05-W05'])
  })
  it('due = a card due today or earlier', () => {
    expect(wordsInRange(LESSON_5, cards, logs, 'due', now)).toEqual(['L05-W02'])
  })
  it('wrong = missed in the last 7 days', () => {
    expect(wordsInRange(LESSON_5, cards, logs, 'wrong', now)).toEqual(['L05-W09'])
  })
  it('shuffle keeps every word once', () => {
    const ids = LESSON_5.words.map((w) => w.id)
    const s = playlist(ids, true, seeded(7))
    expect(s).not.toEqual(ids)
    expect([...s].sort()).toEqual([...ids].sort())
    expect(playlist(ids, false)).toEqual(ids)
  })
  it('bad saved prefs fall back to the defaults', () => {
    expect(parsePrefs({ pause: 4, repeat: 3, range: 'nope', pinyin: false })).toEqual({ ...DEFAULT_PREFS, repeat: 3, pinyin: false })
    expect(parsePrefs(null)).toEqual(DEFAULT_PREFS)
  })
})

describe('runner timing', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => vi.useRealTimers())

  /** Each sound lasts 1 s; records what was shown and played, with times. */
  function setup(prefs: Partial<SlideshowPrefs> = {}, ids = ['L05-W27', 'L05-W01']) {
    const events: string[] = []
    const states: RunnerState[] = []
    let cancelSound: (() => void) | null = null
    const t0 = Date.now()
    const at = () => `${Math.round((Date.now() - t0) / 100) / 10}s`
    const runner = new SlideshowRunner(
      ids.map((id) => wordById(LESSON_5, id)),
      { ...DEFAULT_PREFS, ...prefs },
      {
        show: (s: Step, i) => events.push(`${at()} show ${i}:${s.face}`),
        play: (cue: AudioCue) =>
          new Promise<void>((resolve) => {
            events.push(`${at()} play ${cue.clipId}${cue.slow ? ' slow' : ''}`)
            const t = setTimeout(resolve, 1000)
            cancelSound = () => {
              clearTimeout(t)
              resolve()
            }
          }),
        cancel: () => cancelSound?.(),
        wait: (ms) => new Promise((r) => setTimeout(r, ms)),
        now: () => Date.now(),
        onState: (s) => states.push(s),
      },
    )
    return { runner, events, states }
  }

  it('plays each step, waits the pause, then goes to the next word', async () => {
    const { runner, events, states } = setup()
    runner.play()
    await vi.advanceTimersByTimeAsync(12_000 + 3_000)
    expect(events.slice(0, 9)).toEqual([
      '0s show 0:word-zh',
      '0s play L05-W27',
      '3s show 0:word-ja', // 1 s sound + 2 s pause
      '3s play L05-W27-ja',
      '6s show 0:ex-zh',
      '6s play L05-W27-ex',
      '9s show 0:ex-ja',
      '9s play L05-W27-ex-ja',
      '12s show 1:word-zh',
    ])
    expect(runner.state.wordIndex).toBe(1)
    expect(states.at(-1)?.playing).toBe(true)
  })

  it('stops with "done" after the last word', async () => {
    const { runner, states } = setup({}, ['L05-W27'])
    runner.play()
    await vi.advanceTimersByTimeAsync(20_000)
    expect(states.at(-1)).toMatchObject({ playing: false, ended: 'done' })
  })

  it('くりかえし: after the last word it starts again from the first, without stopping', async () => {
    const { runner, events, states } = setup({ loop: true }, ['L05-W27'])
    runner.play()
    await vi.advanceTimersByTimeAsync(13_000)
    expect(events).toContain('12s show 0:word-zh')
    expect(states.at(-1)).toMatchObject({ playing: true })
    expect(states.some((s) => s.ended)).toBe(false)
  })

  it('くりかえし: next at the last word wraps to the first', async () => {
    const { runner, events } = setup({ loop: true })
    runner.seek(1)
    runner.next()
    await vi.advanceTimersByTimeAsync(10)
    expect(runner.state.wordIndex).toBe(0)
    expect(events.at(-1)).toBe('0s show 0:word-zh')
    const off = setup({ loop: false })
    off.runner.seek(1)
    off.runner.next()
    expect(off.runner.state.wordIndex).toBe(1)
  })

  it('くりかえし is saved with the other prefs', () => {
    expect(parsePrefs({ loop: true }).loop).toBe(true)
    expect(parsePrefs({ loop: 'yes' }).loop).toBe(false)
  })

  it('pause stops at once; play replays the same step', async () => {
    const { runner, events } = setup()
    runner.play()
    await vi.advanceTimersByTimeAsync(3_500) // inside word-ja's sound
    runner.pause()
    const n = events.length
    await vi.advanceTimersByTimeAsync(10_000)
    expect(events.length).toBe(n) // nothing more while paused
    runner.play()
    await vi.advanceTimersByTimeAsync(100)
    expect(events.slice(n)).toEqual(['13.5s show 0:word-ja', '13.5s play L05-W27-ja'])
  })

  it('next and prev jump between words and restart from the first step', async () => {
    const { runner, events } = setup()
    runner.play()
    await vi.advanceTimersByTimeAsync(4_000)
    runner.next()
    await vi.advanceTimersByTimeAsync(100)
    expect(events.slice(-2)).toEqual(['4s show 1:word-zh', '4s play L05-W01'])
    runner.prev() // at step 0: back to the previous word
    await vi.advanceTimersByTimeAsync(100)
    expect(events.slice(-2)).toEqual(['4.1s show 0:word-zh', '4.1s play L05-W27'])
  })

  it('sleep timer stops after the set minutes', async () => {
    const { runner, states } = setup({ sleep: 5 }, LESSON_5.words.map((w) => w.id))
    runner.play()
    await vi.advanceTimersByTimeAsync(5 * 60_000 + 5_000)
    expect(states.at(-1)).toMatchObject({ playing: false, ended: 'sleep' })
    const stoppedAt = runner.state.wordIndex
    await vi.advanceTimersByTimeAsync(60_000)
    expect(runner.state.wordIndex).toBe(stoppedAt)
  })
})
