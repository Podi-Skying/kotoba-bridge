import { describe, expect, it } from 'vitest'
import { LESSON_5 } from '../../src/core/content'
import { makeBackup, parseBackup, DEFAULT_SETTINGS } from '../../src/core/backup'
import {
  buildLesson,
  findDuplicate,
  hiddenId,
  inputFromWord,
  mergeUserWords,
  parseUserWords,
  splitPinyin,
  toneNumberToMark,
  validateCustom,
  wordFromInput,
  type CustomWordInput,
  type UserWordRecord,
} from '../../src/core/userWords'
import { slotForClip } from '../../src/core/voiceSource'
import { pinyin } from 'pinyin-pro'
import * as cn2t from 'opencc-js/cn2t'
import * as t2cn from 'opencc-js/t2cn'

const input = (o: Partial<CustomWordInput> = {}): CustomWordInput => ({
  simplified: '咖啡',
  traditional: '',
  pinyin: 'kā fēi',
  ja: 'コーヒー',
  exampleSimplified: '',
  exampleTraditional: '',
  examplePinyin: '',
  exampleJa: '',
  ...o,
})

const custom = (id: string, at: string, o: Partial<Extract<UserWordRecord, { kind: 'custom' }>> = {}): UserWordRecord => ({
  kind: 'custom',
  id,
  createdAt: at,
  updatedAt: at,
  word: wordFromInput(input()),
  ...o,
})

describe('pinyin typing', () => {
  it('tone numbers become marks on the right vowel', () => {
    expect(['ni3', 'hao3', 'xie4', 'gou3', 'lv4', 'nü3', 'ma5', 'ma', 'Bei3', 'jing1', 'shui3', 'liu2', 'Ou1'].map(toneNumberToMark)).toEqual([
      'nǐ', 'hǎo', 'xiè', 'gǒu', 'lǜ', 'nǚ', 'ma', 'ma', 'Běi', 'jīng', 'shuǐ', 'liú', 'Ōu',
    ])
  })
  it('splits on spaces, apostrophes and tone numbers', () => {
    expect(splitPinyin('ni3hao3')).toEqual(['nǐ', 'hǎo'])
    expect(splitPinyin("  xī'ān ")).toEqual(['xī', 'ān'])
    expect(splitPinyin('kā fēi')).toEqual(['kā', 'fēi'])
  })
})

describe('the add form', () => {
  it('needs Chinese, a meaning, and one syllable per hanzi', () => {
    expect(validateCustom(input())).toEqual({})
    expect(validateCustom(input({ simplified: '' })).simplified).toBeTruthy()
    expect(validateCustom(input({ simplified: 'abc' })).simplified).toContain('漢字')
    expect(validateCustom(input({ ja: ' ' })).ja).toBeTruthy()
    expect(validateCustom(input({ pinyin: 'kā' })).pinyin).toContain('2つ')
    expect(validateCustom(input({ traditional: '咖' })).traditional).toBeTruthy()
    expect(validateCustom(input({ simplified: '一二三四五六七八九十一二三' })).simplified).toContain('12文字')
  })
  it('an example is all or nothing', () => {
    expect(validateCustom(input({ exampleJa: 'コーヒーを飲む' })).exampleSimplified).toBeTruthy()
    expect(validateCustom(input({ exampleSimplified: '我喝咖啡。', examplePinyin: 'wǒ hē kā fēi', exampleJa: 'コーヒーを飲みます。' }))).toEqual({})
    expect(validateCustom(input({ exampleSimplified: '我喝咖啡。', examplePinyin: 'wǒ hē', exampleJa: 'x' })).examplePinyin).toBeTruthy()
  })
  it('stores a clean word: no HTML, traditional defaults to simplified', () => {
    const w = wordFromInput(input({ ja: '<b>コーヒー</b>', exampleSimplified: '我喝咖啡。', examplePinyin: 'wo3 he1 ka1 fei1', exampleJa: '飲む' }))
    expect(w).toMatchObject({ simplified: '咖啡', traditional: '咖啡', py: ['kā', 'fēi'], pinyin: 'kā fēi', ja: 'bコーヒー/b' })
    expect(w.example).toMatchObject({ py: ['wǒ', 'hē', 'kā', 'fēi'], traditional: '我喝咖啡。' })
    expect(inputFromWord(w).examplePinyin).toBe('wǒ hē kā fēi')
  })
  it('warns about a word that already exists', () => {
    expect(findDuplicate(LESSON_5.words, '哪国人')?.id).toBe('L05-W01')
    expect(findDuplicate(LESSON_5.words, '哪國人')?.id).toBe('L05-W01')
    expect(findDuplicate(LESSON_5.words, '咖啡')).toBeUndefined()
  })
})

describe('automatic pinyin and 簡/繁 (the libraries the form loads)', () => {
  it('reads in context, one syllable per hanzi', () => {
    const py = pinyin('我会说汉语', { type: 'array', toneType: 'symbol', nonZh: 'removed' }) as string[]
    expect(py).toEqual(['wǒ', 'huì', 'shuō', 'hàn', 'yǔ'])
    expect(validateCustom(input({ simplified: '我会说汉语', pinyin: py.join(' ') })).pinyin).toBeUndefined()
  })
  it('converts both ways with phrases (头发 → 頭髮)', () => {
    const toT = cn2t.Converter({ from: 'cn', to: 'tw' })
    const toS = t2cn.Converter({ from: 'tw', to: 'cn' })
    expect(toT('头发')).toBe('頭髮')
    expect(toT('哪国人')).toBe('哪國人')
    expect(toS('說漢語')).toBe('说汉语')
  })
})

describe('the studied list', () => {
  it('adds own cards after the textbook, 「今日から学ぶ」 ones first; hides hidden ones', () => {
    const recs: UserWordRecord[] = [
      custom('custom-b', '2026-12-15T02:00:00Z'),
      custom('custom-a', '2026-12-15T01:00:00Z', { learnFirst: true }),
      custom('custom-gone', '2026-12-15T03:00:00Z', { deleted: true, word: undefined }),
      { kind: 'hidden', id: hiddenId('L05-W02'), wordId: 'L05-W02', hidden: true, updatedAt: '2026-12-15T00:00:00Z' },
      { kind: 'hidden', id: hiddenId('L05-W03'), wordId: 'L05-W03', hidden: false, updatedAt: '2026-12-15T00:00:00Z' },
    ]
    const u = buildLesson(LESSON_5, recs)
    const ids = u.lesson.words.map((w) => w.id)
    expect(ids[0]).toBe('custom-a')
    expect(ids.at(-1)).toBe('custom-b')
    expect(ids).not.toContain('L05-W02')
    expect(ids).toContain('L05-W03')
    expect(ids).not.toContain('custom-gone')
    expect(u.hidden.map((w) => w.id)).toEqual(['L05-W02'])
    expect(u.all).toHaveLength(LESSON_5.words.length + 2)
  })
  it('own recordings work for own cards', () => {
    expect(slotForClip('custom-0f1e2d3c-aaaa-4bbb-8ccc-123456789abc')).toEqual({ wordId: 'custom-0f1e2d3c-aaaa-4bbb-8ccc-123456789abc', kind: 'word' })
    expect(slotForClip('custom-0f1e2d3c-aaaa-4bbb-8ccc-123456789abc-ex')).toEqual({ wordId: 'custom-0f1e2d3c-aaaa-4bbb-8ccc-123456789abc', kind: 'sentence' })
  })
})

describe('sync and backup', () => {
  it('newer copy wins per card; a delete (tombstone) is not undone by an older copy', () => {
    const local = [custom('custom-a', '2026-12-15T01:00:00Z', { deleted: true, word: undefined, updatedAt: '2026-12-15T05:00:00Z' })]
    const remote = [custom('custom-a', '2026-12-15T01:00:00Z'), custom('custom-b', '2026-12-15T02:00:00Z')]
    const m = mergeUserWords(local, remote)
    expect(m.find((r) => r.id === 'custom-a')).toMatchObject({ deleted: true })
    expect(m.map((r) => r.id)).toEqual(['custom-a', 'custom-b'])
    // An edit made later on the other device wins.
    const edited = custom('custom-b', '2026-12-15T02:00:00Z', { updatedAt: '2026-12-15T09:00:00Z', word: wordFromInput(input({ ja: '珈琲' })) })
    expect(mergeUserWords(m, [edited]).find((r) => r.id === 'custom-b')).toMatchObject({ word: { ja: '珈琲' } })
  })
  it('a backup keeps own and hidden cards; bad records are dropped', () => {
    const words: UserWordRecord[] = [
      custom('custom-a', '2026-12-15T01:00:00Z', { learnFirst: true }),
      { kind: 'hidden', id: hiddenId('L05-W02'), wordId: 'L05-W02', hidden: true, updatedAt: '2026-12-15T00:00:00Z' },
    ]
    const b = parseBackup(JSON.stringify(makeBackup([], [], DEFAULT_SETTINGS, new Date(), words)))
    expect(b.words).toEqual(words)
    expect(parseUserWords([{ kind: 'custom', id: 'custom-x', updatedAt: 'x', word: { simplified: '咖啡', py: ['kā'] } }, { kind: 'custom', id: '<script>', updatedAt: 'x' }, null])).toEqual([])
    // Files from before this version have no words.
    const old = makeBackup([], [], DEFAULT_SETTINGS) as Partial<ReturnType<typeof makeBackup>>
    delete old.words
    expect(parseBackup(JSON.stringify(old)).words).toEqual([])
  })
})
