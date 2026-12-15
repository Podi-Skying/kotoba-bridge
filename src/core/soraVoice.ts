// そら先生's voice pack: what he says when tapped. He is a young tomcat
// with a little boy's voice. All his words live here, in one place, so
// they can be translated later. Clip files: public/audio/sora/<id>.mp3
// (made by scripts/gen-sora-voice.mjs from this list).

import type { SoraPose } from './sora'

export type SoraMood = 'greet' | 'cheer' | 'comfort' | 'sleepy' | 'curious' | 'english' | 'chinese' | 'silly'

export interface SoraVoiceLine {
  id: string
  /** Shown as his speech bubble. */
  text: string
  /** Spoken by the TTS voice when it differs from the text (readings). */
  say?: string
  mood: SoraMood
  pose: SoraPose
}

export const SORA_VOICE: SoraVoiceLine[] = [
  { id: 'greet-1', text: 'にゃ！ そらだよ。', mood: 'greet', pose: 'wave' },
  { id: 'greet-2', text: 'こんにちは！ きょうも いっしょに がんばろ！', mood: 'greet', pose: 'wave' },
  { id: 'cheer-1', text: 'すごいにゃ！', mood: 'cheer', pose: 'cheer' },
  { id: 'cheer-2', text: 'やったね！ その ちょうし！', mood: 'cheer', pose: 'cheer' },
  { id: 'comfort-1', text: 'だいじょうぶ。 また いっしょに やろう。', mood: 'comfort', pose: 'listen' },
  { id: 'comfort-2', text: 'ゆっくりで いいんだよ。', mood: 'comfort', pose: 'listen' },
  { id: 'sleepy-1', text: 'ふわぁ…… ちょっと ねむいにゃ。', mood: 'sleepy', pose: 'sleep' },
  { id: 'curious-1', text: 'なになに？ なにを べんきょうしてるの？', mood: 'curious', pose: 'peek' },
  { id: 'curious-2', text: 'うーん、 つぎは どの ことばに しようかな。', mood: 'curious', pose: 'think' },
  { id: 'english-1', text: 'いまね、 英語の じゅぎょうを じゅんびしてるんだ。 もうすこし まっててね！', say: 'いまね、えいごの じゅぎょうを じゅんびしてるんだ。もうすこし まっててね！', mood: 'english', pose: 'point' },
  { id: 'english-2', text: 'これから 英語や ほかの ことばも いっしょに まなべるように なるよ。', say: 'これから えいごや ほかの ことばも いっしょに まなべるように なるよ。', mood: 'english', pose: 'point' },
  { id: 'chinese-1', text: 'ニーハオ！ 中国語で「こんにちは」だよ。', say: 'ニーハオ！ ちゅうごくごで、こんにちは、だよ。', mood: 'chinese', pose: 'wave' },
  { id: 'chinese-2', text: 'シエシエ！ 「ありがとう」って いみだよ。', mood: 'chinese', pose: 'cheer' },
  { id: 'silly-1', text: 'くすぐったいにゃ！', mood: 'silly', pose: 'cheer' },
  { id: 'silly-2', text: 'はこ、 だいすき。 はいっても いい？', mood: 'silly', pose: 'box' },
]

/** The dialog's own words (the English lessons are coming). */
export const SORA_DIALOG = {
  title: 'そら先生',
  soon: 'いまは 英語の じゅぎょうを じゅんびちゅうだよ。もうすこし まっててね！',
  more: 'これから 英語や ほかの ことばも いっしょに まなべるようになるよ。',
  languagesTitle: 'まなべる ことば',
  languages: [
    { name: '中国語', state: 'いま まなべます', ready: true },
    { name: '英語', state: 'じゅんびちゅう', ready: false },
    { name: 'ほかの ことば', state: 'じゅんびちゅう', ready: false },
  ],
  close: 'とじる',
  hint: 'そら先生を タップすると おしゃべりするよ',
} as const

/** Picks a line at random, never the same one twice in a row. */
export function pickLine(lines: readonly SoraVoiceLine[], lastId: string | null, random: () => number = Math.random): SoraVoiceLine {
  const pool = lines.length > 1 ? lines.filter((l) => l.id !== lastId) : lines
  return pool[Math.min(pool.length - 1, Math.floor(random() * pool.length))]
}

/** Taps closer together than this are ignored, so clips never stack. */
export const TAP_GAP_MS = 600

/** Remembers the last line and tap time: picks the next line, or null while too soon. */
export class SoraTalker {
  private lastId: string | null = null
  private lastAt = -Infinity
  private lines: readonly SoraVoiceLine[]
  private random: () => number
  constructor(lines: readonly SoraVoiceLine[] = SORA_VOICE, random: () => number = Math.random) {
    this.lines = lines
    this.random = random
  }
  next(now: number, first?: string): SoraVoiceLine | null {
    if (now - this.lastAt < TAP_GAP_MS) return null
    this.lastAt = now
    const forced = first ? this.lines.find((l) => l.id === first) : undefined
    const line = forced && forced.id !== this.lastId ? forced : pickLine(this.lines, this.lastId, this.random)
    this.lastId = line.id
    return line
  }
}
