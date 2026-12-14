import { afterEach, describe, expect, it } from 'vitest'
import { hanzi, LESSON_5 } from '../../src/core/content'
import {
  AnswerQueue,
  boxDistribution,
  cardId,
  firstCard,
  makeQuestion,
  MatchingGame,
  newWords,
  type Tile,
} from '../../src/core/practice'
import { dueCards } from '../../src/core/leitner'
import { seeded } from './seeded'

const originalTZ = process.env.TZ
afterEach(() => {
  process.env.TZ = originalTZ
})

describe('Lesson 5 content', () => {
  it('is complete', () => {
    expect(LESSON_5.lesson).toBe(5)
    expect(LESSON_5.words).toHaveLength(30)
    expect(LESSON_5.patterns).toHaveLength(4)
    expect(new Set(LESSON_5.words.map((w) => w.id)).size).toBe(30)
    for (const w of LESSON_5.words) {
      expect(w.simplified && w.traditional && w.pinyin && w.ja, w.id).toBeTruthy()
      expect(w.example, w.id).toBeDefined()
      expect([...w.simplified].length, w.id).toBe([...w.traditional].length)
    }
    for (const p of LESSON_5.patterns) expect(p.examples).toHaveLength(2)
  })

  it('has the required own example sentences', () => {
    const all = new Set([
      ...LESSON_5.words.flatMap((w) => (w.example ? [w.example.simplified] : [])),
      ...LESSON_5.patterns.flatMap((p) => p.examples.map((e) => e.simplified)),
    ])
    for (const s of ['你喝什么？', '你要哪个？', '你是哪国人？', '这个菜怎么做？', '你怎么不来？', '青岛啤酒怎么样？']) {
      expect(all.has(s), s).toBe(true)
    }
  })

  it('switches script', () => {
    const w = LESSON_5.words.find((x) => x.simplified === '怎么样')!
    expect(hanzi(w, 'simplified')).toBe('怎么样')
    expect(hanzi(w, 'traditional')).toBe('怎麼樣')
    expect(hanzi(w.example!, 'traditional')).toBe('青島啤酒怎麼樣？')
  })
})

describe('MatchingGame', () => {
  const ids = ['a', 'b', 'c', 'd', 'e']
  const t = (wordId: string, side: Tile['side']): Tile => ({ wordId, side })
  const game = () => new MatchingGame(ids, seeded(7))

  it('holds every word once on each side', () => {
    const g = game()
    expect(new Set(g.left.map((x) => x.wordId))).toEqual(new Set(ids))
    expect(new Set(g.right.map((x) => x.wordId))).toEqual(new Set(ids))
    expect(g.left.every((x) => x.side === 'chinese')).toBe(true)
    expect(g.right.every((x) => x.side === 'japanese')).toBe(true)
  })

  it('matches a correct pair, from either side', () => {
    const g = game()
    expect(g.tap(t('a', 'chinese'))).toEqual({ kind: 'selected' })
    expect(g.tap(t('a', 'japanese'))).toEqual({ kind: 'matched', wordId: 'a' })
    expect(g.selected).toBeNull()
    expect(g.tap(t('a', 'chinese'))).toEqual({ kind: 'ignored' })
    g.tap(t('b', 'japanese'))
    expect(g.tap(t('b', 'chinese'))).toEqual({ kind: 'matched', wordId: 'b' })
  })

  it('counts a wrong pair and clears the selection', () => {
    const g = game()
    g.tap(t('a', 'chinese'))
    expect(g.tap(t('b', 'japanese'))).toEqual({ kind: 'mismatched', first: t('a', 'chinese'), second: t('b', 'japanese') })
    expect(g.mistakes).toBe(1)
    expect(g.selected).toBeNull()
    expect(g.matched.size).toBe(0)
  })

  it('switches selection on the same side and deselects on the same tile', () => {
    const g = game()
    g.tap(t('a', 'chinese'))
    expect(g.tap(t('b', 'chinese'))).toEqual({ kind: 'selected' })
    expect(g.selected).toEqual(t('b', 'chinese'))
    expect(g.tap(t('b', 'chinese'))).toEqual({ kind: 'deselected' })
  })

  it('completes', () => {
    const g = game()
    for (const id of ids) {
      g.tap(t(id, 'chinese'))
      g.tap(t(id, 'japanese'))
    }
    expect(g.isComplete).toBe(true)
  })
})

describe('choice questions', () => {
  it('have 4 distinct options including the answer', () => {
    const pool = Array.from({ length: 30 }, (_, i) => `w${i}`)
    const r = seeded(3)
    for (const target of pool) {
      const q = makeQuestion(target, 'zhToJa', pool, 4, r)
      expect(q.options).toHaveLength(4)
      expect(new Set(q.options).size).toBe(4)
      expect(q.options).toContain(target)
    }
  })

  it('use fewer options when the pool is small', () => {
    expect(new Set(makeQuestion('a', 'jaToZh', ['a', 'b'], 4, seeded(3)).options)).toEqual(new Set(['a', 'b']))
  })

  it('give each direction its own card id', () => {
    expect(cardId('w', 'zhToJa')).not.toBe(cardId('w', 'jaToZh'))
  })
})

describe('AnswerQueue', () => {
  it('requeues a wrong answer at the end as practice', () => {
    const q = new AnswerQueue(['a', 'b', 'c'])
    expect(q.answer(false)?.isPractice).toBe(false)
    q.answer(true)
    q.answer(true)
    expect(q.current).toEqual({ item: 'a', isPractice: true })
    q.answer(true)
    expect(q.isFinished).toBe(true)
    expect(q.passed).toEqual(new Set(['a', 'b', 'c']))
    expect(q.missedFirstTime).toEqual(new Set(['a']))
    expect(q.scheduledCount).toBe(3)
  })

  it('caps retries', () => {
    const q = new AnswerQueue(['a'], undefined, 3)
    q.answer(false)
    q.answer(false)
    q.answer(false)
    expect(q.isFinished).toBe(true)
    expect(q.passed.has('a')).toBe(false)
  })
})

describe('planning', () => {
  it('respects the daily new-word limit and lesson order', () => {
    const order = ['w1', 'w2', 'w3', 'w4', 'w5', 'w6', 'w7']
    expect(newWords(order, new Set(), 0, 5)).toEqual(['w1', 'w2', 'w3', 'w4', 'w5'])
    expect(newWords(order, new Set(['w1', 'w2', 'w3']), 3, 5)).toEqual(['w4', 'w5'])
    expect(newWords(order, new Set(['w1']), 5, 5)).toEqual([])
  })

  it('counts cards per box', () => {
    expect(boxDistribution([1, 1, 2, 7, 7, 7])).toEqual([2, 1, 0, 0, 0, 0, 3])
  })

  it('creates a first card in box 1, due tomorrow, answered today', () => {
    process.env.TZ = 'Asia/Tokyo'
    const now = new Date(2026, 11, 14, 21)
    const c = firstCard('x', now)
    expect(c).toMatchObject({ box: 1, dueDay: '2026-12-15', lastAnsweredDay: '2026-12-14' })
    expect(dueCards([c], now)).toEqual([])
  })
})
