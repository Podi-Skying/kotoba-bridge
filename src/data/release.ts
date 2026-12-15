// The latest release note, shown once on the home screen after an update
// (see core/release.ts and docs/RELEASE_NOTES.md). Only this one note is
// ever shown: older notes are replaced, never queued.

import type { SoraPose } from '../core/sora'

export interface ReleaseNote {
  /** Bump with every release that should be announced (YYYY.MM.DD, plus .2 for a second one that day). */
  version: string
  /** For the sheet, e.g. 2026年12月15日 */
  date: string
  /** At most 4 short, friendly lines in Japanese. */
  bullets: string[]
  pose?: SoraPose
}

export const RELEASE: ReleaseNote = {
  version: '2026.12.15',
  date: '2026年12月15日',
  bullets: [
    'そら先生といっしょに、紙のカードみたいな新しいデザインになりました。ピンインは漢字の真上にそろいます。',
    '自然な声で読み上げます。「自動再生」は、ほかのアプリに切りかえても画面をロックしても続きます。',
    '「発音れんしゅう」で自分の声を録音できます。Google でログインすると、記録も録音もほかの端末と同期します。',
    '「学習の記録」と、毎日のリマインダー（通知・カレンダー）を追加しました。',
  ],
  pose: 'cheer',
}
