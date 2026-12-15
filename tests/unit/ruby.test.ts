import { describe, expect, it } from 'vitest'
import { isHan, LESSON_5, rubyPairs, type Example } from '../../src/core/content'

/** Every item that carries pinyin: title, words, examples, patterns, pattern examples. */
function allItems(): [string, Example][] {
  const out: [string, Example][] = [['title', LESSON_5.title]]
  for (const w of LESSON_5.words) {
    out.push([w.id, w])
    if (w.example) out.push([`${w.id} example`, w.example])
  }
  for (const p of LESSON_5.patterns) {
    out.push([p.id, p])
    p.examples.forEach((ex, i) => out.push([`${p.id} example ${i + 1}`, ex]))
  }
  return out
}

const letters = (s: string) => s.toLowerCase().normalize('NFC').replace(/[^\p{L}\p{M}]/gu, '')

describe('per-character pinyin', () => {
  const items = allItems()

  it('covers every item', () => {
    expect(items.length).toBeGreaterThan(60)
  })

  it.each(items)('%s: one syllable per hanzi in both scripts', (_id, item) => {
    const simp = [...item.simplified].filter(isHan)
    const trad = [...item.traditional].filter(isHan)
    expect(item.py.length).toBe(simp.length)
    expect(item.py.length).toBe(trad.length)
    for (const s of item.py) expect(s).toMatch(/^[\p{L}\p{M}]+$/u)
  })

  it.each(items)('%s: syllables spell the written pinyin', (_id, item) => {
    expect(letters(item.py.join(''))).toBe(letters(item.pinyin))
  })

  it('pairs punctuation with empty pinyin and keeps both scripts in step', () => {
    const ex = LESSON_5.words.find((w) => w.simplified === '怎么样')!.example!
    expect(rubyPairs(ex, 'traditional')).toEqual([
      ['青', 'Qīng'], ['島', 'dǎo'], ['啤', 'pí'], ['酒', 'jiǔ'], ['怎', 'zěn'], ['麼', 'me'], ['樣', 'yàng'], ['？', ''],
    ])
    expect(rubyPairs(ex, 'simplified').map((p) => p[1])).toEqual(rubyPairs(ex, 'traditional').map((p) => p[1]))
  })

  it('gives 儿 its own r', () => {
    const w = LESSON_5.words.find((x) => x.simplified === '花儿')!
    expect(rubyPairs(w, 'simplified')).toEqual([['花', 'huā'], ['儿', 'r']])
  })
})
