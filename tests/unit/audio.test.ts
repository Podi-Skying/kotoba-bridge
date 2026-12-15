import { describe, expect, it } from 'vitest'
import {
  EMPTY_MANIFEST,
  parseManifest,
  rankVoices,
  resolveClip,
  japaneseItems,
  japaneseSpeech,
  speakItems,
  voiceQualityLabel,
  type AudioManifest,
} from '../../src/core/audio'
import { LESSON_5 } from '../../src/core/content'

const manifest: AudioManifest = {
  version: 1,
  clips: { 'L05-W01': { source: 'tts' }, 'L05-W01-slow': { source: 'tts' }, 'L05-W02': { source: 'human' } },
}

describe('clip resolve and fallback', () => {
  it('finds a listed clip under the base path', () => {
    expect(resolveClip(manifest, 'L05-W01', false, '/kotoba-bridge/')).toBe('/kotoba-bridge/audio/zh/L05-W01.mp3')
    expect(resolveClip(manifest, 'L05-W01', false, '/')).toBe('/audio/zh/L05-W01.mp3')
    expect(resolveClip(manifest, 'L05-W01', false, '/sub')).toBe('/sub/audio/zh/L05-W01.mp3')
  })

  it('uses the slow clip for slow playback', () => {
    expect(resolveClip(manifest, 'L05-W01', true, '/')).toBe('/audio/zh/L05-W01-slow.mp3')
  })

  it('returns null (device voice) when a clip is missing', () => {
    expect(resolveClip(manifest, 'L05-W03', false, '/')).toBeNull()
    // No slow clip: the normal clip is not used as a "slow" one.
    expect(resolveClip(manifest, 'L05-W02', true, '/')).toBeNull()
    expect(resolveClip(EMPTY_MANIFEST, 'L05-W01', false, '/')).toBeNull()
  })

  it('treats a malformed manifest as empty and drops bad entries', () => {
    expect(parseManifest(null)).toEqual(EMPTY_MANIFEST)
    expect(parseManifest({ version: 2, clips: {} })).toEqual(EMPTY_MANIFEST)
    expect(
      parseManifest({ version: 1, clips: { 'L05-W01': { source: 'tts' }, 'bad/../id': { source: 'tts' }, 'L05-W02': { source: 'robot' } } }),
    ).toEqual({ version: 1, clips: { 'L05-W01': { source: 'tts' } } })
  })
})

describe('speak items', () => {
  const items = speakItems(LESSON_5)

  it('covers every word, example and grammar example once', () => {
    const ids = items.map((i) => i.id)
    expect(new Set(ids).size).toBe(ids.length)
    expect(ids).toContain('L05-W01')
    expect(ids).toContain('L05-W01-ex')
    expect(ids).toContain('L05-P1-ex1')
    expect(ids).toContain('L05-P4-ex2')
    expect(items.length).toBe(LESSON_5.words.length * 2 + LESSON_5.patterns.reduce((n, p) => n + p.examples.length, 0))
  })

  it('uses simplified text', () => {
    expect(items.find((i) => i.id === 'L05-W01')?.text).toBe('哪国人')
  })
})

describe('voice ranking', () => {
  const v = (name: string, lang: string, voiceURI: string) => ({ name, lang, voiceURI })
  const voices = [
    v('Grandma', 'zh-CN', 'com.apple.eloquence.zh-CN.Grandma'),
    v('Meijia', 'zh-TW', 'com.apple.voice.compact.zh-TW.Meijia'),
    v('Tingting', 'zh-CN', 'com.apple.voice.compact.zh-CN.Tingting'),
    v('Lili', 'zh-CN', 'com.apple.voice.premium.zh-CN.Lili'),
    v('Tingting', 'zh-CN', 'com.apple.voice.enhanced.zh-CN.Tingting'),
    v('Samantha', 'en-US', 'com.apple.voice.compact.en-US.Samantha'),
  ]

  it('orders Premium, Enhanced, normal, novelty; drops non-Chinese', () => {
    expect(rankVoices(voices).map((x) => x.voiceURI)).toEqual([
      'com.apple.voice.premium.zh-CN.Lili',
      'com.apple.voice.enhanced.zh-CN.Tingting',
      'com.apple.voice.compact.zh-CN.Tingting',
      'com.apple.voice.compact.zh-TW.Meijia',
      'com.apple.eloquence.zh-CN.Grandma',
    ])
  })

  it('labels quality in Japanese', () => {
    expect(voiceQualityLabel(voices[3])).toBe('プレミアム')
    expect(voiceQualityLabel(voices[4])).toBe('拡張')
    expect(voiceQualityLabel(voices[2])).toBe('')
  })
})

describe('Japanese meanings', () => {
  it('resolves ja clips from audio/ja and keeps lang when parsing', () => {
    const m = parseManifest({ version: 1, clips: { 'L05-W01-ja': { source: 'tts', lang: 'ja' }, 'L05-W02-ja': { source: 'tts', lang: 'xx' } } })
    expect(m.clips['L05-W01-ja']).toEqual({ source: 'tts', lang: 'ja' })
    expect(m.clips['L05-W02-ja']).toEqual({ source: 'tts' })
    expect(resolveClip(m, 'L05-W01-ja', false, '/kb/')).toBe('/kb/audio/ja/L05-W01-ja.mp3')
  })

  it('reads aloud without the eye-only marks', () => {
    expect(japaneseSpeech('〜から来る')).toBe('から来る')
    expect(japaneseSpeech('なに・どんな')).toBe('なに、どんな')
    expect(japaneseSpeech('（飲んで）おいしい')).toBe('飲んで、おいしい')
  })

  it('has one clip per word and per word example', () => {
    const items = japaneseItems(LESSON_5)
    expect(items).toHaveLength(LESSON_5.words.length + LESSON_5.words.filter((w) => w.example).length)
    expect(items.every((i) => i.id.endsWith('-ja') && i.text)).toBe(true)
  })

  it('every Japanese clip is in the manifest', async () => {
    const { readFileSync } = await import('node:fs')
    const m = parseManifest(JSON.parse(readFileSync('public/audio/manifest.json', 'utf8')))
    for (const i of japaneseItems(LESSON_5)) expect(m.clips[i.id], i.id).toEqual({ source: 'tts', lang: 'ja' })
  })
})
