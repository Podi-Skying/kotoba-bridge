// Pre-made audio clips for words and example sentences.
//
// Clip files live in public/audio/zh/<clipId>.mp3, with an optional slow
// variant <clipId>-slow.mp3. Japanese meanings (for the slideshow) live in
// public/audio/ja/<clipId>.mp3 with ids ending in -ja. public/audio/manifest.json lists which files
// exist and where each came from (tts or a human recording). The app plays a
// listed clip and falls back to the device voice when there is none.
//
// This file has no imports with side effects, so Node scripts can import it.

import type { Lesson } from './content'

export type ClipSource = 'tts' | 'human'

export type ClipLang = 'zh' | 'ja'

export interface ClipInfo {
  source: ClipSource
  /** Folder under audio/; missing means zh. */
  lang?: ClipLang
}

export interface AudioManifest {
  version: 1
  clips: Record<string, ClipInfo>
}

export const EMPTY_MANIFEST: AudioManifest = { version: 1, clips: {} }

export const SLOW_SUFFIX = '-slow'

/** One thing that can be read aloud. */
export interface SpeakItem {
  /** Stable clip id, e.g. L05-W01, L05-W01-ex, L05-P1-ex2. */
  id: string
  /** Simplified Chinese text sent to TTS and to the device voice. */
  text: string
  pinyin: string
  ja: string
}

export const wordClipId = (wordId: string) => wordId
export const exampleClipId = (wordId: string) => `${wordId}-ex`
export const patternExampleClipId = (patternId: string, index: number) => `${patternId}-ex${index + 1}`
export const slowClipId = (id: string) => `${id}${SLOW_SUFFIX}`
export const japaneseClipId = (id: string) => `${id}-ja`

/**
 * The Japanese meaning as it should be read aloud: the 〜 placeholder and
 * brackets are for the eye only; ・ between alternatives becomes a pause.
 */
export function japaneseSpeech(ja: string): string {
  return ja
    .replace(/[〜～]/g, '')
    .replace(/[（(]([^）)]*)[）)]/g, '$1、')
    .replace(/・/g, '、')
    .replace(/、+$/, '')
    .trim()
}

/** Japanese meanings of every word and word example (slideshow audio). */
export function japaneseItems(lesson: Lesson): SpeakItem[] {
  const items: SpeakItem[] = []
  for (const w of lesson.words) {
    items.push({ id: japaneseClipId(wordClipId(w.id)), text: japaneseSpeech(w.ja), pinyin: '', ja: w.ja })
    if (w.example) items.push({ id: japaneseClipId(exampleClipId(w.id)), text: japaneseSpeech(w.example.ja), pinyin: '', ja: w.example.ja })
  }
  return items
}

/** Every word, word example and grammar example in a lesson, in lesson order. */
export function speakItems(lesson: Lesson): SpeakItem[] {
  const items: SpeakItem[] = []
  for (const w of lesson.words) {
    items.push({ id: wordClipId(w.id), text: w.simplified, pinyin: w.pinyin, ja: w.ja })
    if (w.example) items.push({ id: exampleClipId(w.id), text: w.example.simplified, pinyin: w.example.pinyin, ja: w.example.ja })
  }
  for (const p of lesson.patterns) {
    p.examples.forEach((ex, i) => {
      items.push({ id: patternExampleClipId(p.id, i), text: ex.simplified, pinyin: ex.pinyin, ja: ex.ja })
    })
  }
  return items
}

/** Checks a manifest read from the network; anything malformed becomes empty. */
export function parseManifest(raw: unknown): AudioManifest {
  if (!raw || typeof raw !== 'object') return EMPTY_MANIFEST
  const r = raw as { version?: unknown; clips?: unknown }
  if (r.version !== 1 || !r.clips || typeof r.clips !== 'object') return EMPTY_MANIFEST
  const clips: Record<string, ClipInfo> = {}
  for (const [id, info] of Object.entries(r.clips as Record<string, unknown>)) {
    const { source, lang } = (info ?? {}) as { source?: unknown; lang?: unknown }
    if (/^[A-Za-z0-9-]+$/.test(id) && (source === 'tts' || source === 'human')) clips[id] = lang === 'ja' ? { source, lang } : { source }
  }
  return { version: 1, clips }
}

/**
 * URL of the clip to play, or null when the device voice must be used.
 * For slow playback only the slow clip counts: playing the normal clip
 * instead would not be slow.
 */
export function resolveClip(manifest: AudioManifest, id: string, slow: boolean, base: string): string | null {
  const clipId = slow ? slowClipId(id) : id
  const info = manifest.clips[clipId]
  if (!info) return null
  return `${base.endsWith('/') ? base : `${base}/`}audio/${info.lang ?? 'zh'}/${clipId}.mp3`
}

/** Minimal shape of a speechSynthesis voice, so ranking can be tested in Node. */
export interface VoiceLike {
  name: string
  lang: string
  voiceURI: string
}

// Apple novelty voices (Eddy, Flo, Grandma ...) sound the most synthetic.
const NOVELTY = /eloquence|\b(eddy|flo|grandma|grandpa|reed|rocko|sandy|shelley)\b/i

/** Lower is better: Premium, then Enhanced, then normal, then novelty; zh-CN before zh-TW before others. */
export function voiceRank(v: VoiceLike): number {
  const id = `${v.voiceURI} ${v.name}`
  const quality = /premium|プレミアム/i.test(id) ? 0 : /enhanced|拡張/i.test(id) ? 1 : NOVELTY.test(id) ? 3 : 2
  const lang = v.lang.replace('_', '-')
  const region = lang.startsWith('zh-CN') ? 0 : lang.startsWith('zh-TW') ? 1 : 2
  return quality * 10 + region
}

export function isChineseVoice(v: VoiceLike): boolean {
  const lang = v.lang.toLowerCase().replace('_', '-')
  return lang.startsWith('zh') || lang.startsWith('cmn')
}

export function rankVoices<T extends VoiceLike>(voices: T[]): T[] {
  return voices.filter(isChineseVoice).sort((a, b) => voiceRank(a) - voiceRank(b))
}

/** Short label for the settings list. */
export function voiceQualityLabel(v: VoiceLike): string {
  const q = Math.floor(voiceRank(v) / 10)
  return q === 0 ? 'プレミアム' : q === 1 ? '拡張' : ''
}
