import { describe, expect, it } from 'vitest'
import { pickLine, SORA_VOICE, SoraTalker, TAP_GAP_MS } from '../../src/core/soraVoice'
import { SORA_POSES } from '../../src/core/sora'
import { boardsOf } from '../../src/screens/matching'
import { makeQuestion } from '../../src/core/practice'

describe('そら先生 voice pack', () => {
  it('has 12-16 short lines, each with a known pose and a unique id', () => {
    expect(SORA_VOICE.length).toBeGreaterThanOrEqual(12)
    expect(SORA_VOICE.length).toBeLessThanOrEqual(16)
    expect(new Set(SORA_VOICE.map((l) => l.id)).size).toBe(SORA_VOICE.length)
    for (const l of SORA_VOICE) expect(SORA_POSES).toContain(l.pose)
  })
  it('never says the same line twice in a row', () => {
    let last: string | null = null
    let r = 0
    const random = () => ((r = (r * 9301 + 49297) % 233280), r / 233280)
    for (let i = 0; i < 500; i++) {
      const l = pickLine(SORA_VOICE, last, random)
      expect(l.id).not.toBe(last)
      last = l.id
    }
    // Even a random() stuck on one value.
    expect(pickLine(SORA_VOICE, SORA_VOICE[0].id, () => 0).id).not.toBe(SORA_VOICE[0].id)
  })
  it('ignores taps that come too fast, so clips never stack', () => {
    const t = new SoraTalker()
    expect(t.next(1000, 'greet-1')?.id).toBe('greet-1')
    expect(t.next(1000 + TAP_GAP_MS - 1)).toBeNull()
    const next = t.next(1000 + TAP_GAP_MS)
    expect(next).not.toBeNull()
    expect(next!.id).not.toBe('greet-1')
  })
})

describe('long sessions stay small', () => {
  it('pair boards hold at most 5 pairs, split evenly', () => {
    expect(boardsOf([1, 2, 3, 4, 5]).map((b) => b.length)).toEqual([5])
    expect(boardsOf([1, 2, 3, 4, 5, 6, 7]).map((b) => b.length)).toEqual([4, 3])
    expect(boardsOf(Array.from({ length: 20 }, (_, i) => i)).map((b) => b.length)).toEqual([5, 5, 5, 5])
    expect(boardsOf(Array.from({ length: 11 }, (_, i) => i)).map((b) => b.length)).toEqual([4, 4, 3])
  })
  it('two options never look the same', () => {
    const label = (id: string) => (id.startsWith('dup') ? 'セントラルパーク' : id)
    for (let i = 0; i < 50; i++) {
      const q = makeQuestion('a', 'zhToJa', ['a', 'dup1', 'dup2', 'dup3', 'b', 'c'], 4, Math.random, label)
      const shown = q.options.map(label)
      expect(new Set(shown).size).toBe(shown.length)
      expect(q.options).toContain('a')
    }
  })
})
