// そら先生: the white cat teacher. Poses match the art files in
// public/art/sora/<pose>.webp; lines are short, kind, simple Japanese.

export const SORA_POSES = ['wave', 'point', 'think', 'listen', 'cheer', 'box', 'sleep', 'peek'] as const
export type SoraPose = (typeof SORA_POSES)[number]

export const SORA_LINES = {
  correct: ['正解！そのちょうし！', 'すごい！よく覚えたね。', 'いいね！耳も目もばっちり。', 'さすが！つぎもいこう。'],
  wrong: ['だいじょうぶ。まちがえると覚えるよ。', 'おしい！もう一回見てみよう。', 'ゆっくりでいいよ。カメのボタンで聞いてみてね。', 'つぎは きっとできるよ。'],
  learnDone: ['おつかれさま！今日もよくがんばったね。', 'あしたの復習で、また会おうね。'],
  reviewDone: ['復習おわり！えらいね。', '毎日つづけると、ちゃんと残るよ。'],
  reviewEmpty: ['今日の復習はないよ。ゆっくり休んでね。'],
} as const

export type SoraMoment = keyof typeof SORA_LINES

export const SORA_POSE_FOR: Record<SoraMoment, SoraPose> = {
  correct: 'cheer',
  wrong: 'think',
  learnDone: 'cheer',
  reviewDone: 'cheer',
  reviewEmpty: 'sleep',
}

/** A line for the moment; random is injectable for tests. */
export function soraLine(moment: SoraMoment, random: () => number = Math.random): string {
  const lines = SORA_LINES[moment]
  return lines[Math.min(lines.length - 1, Math.floor(random() * lines.length))]
}

/** localStorage key: the welcome tour has been seen or skipped. */
export const ONBOARDED_KEY = 'kotoba-bridge:onboarded'
