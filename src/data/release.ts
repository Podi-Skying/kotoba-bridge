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
  version: '2026.12.16.3',
  date: '2026年12月16日',
  bullets: [
    'ホームの左上の そら先生を タップしてみてね。おしゃべりして、英語の じゅぎょうの おしらせも あるよ。',
    '復習は 1回 20枚ずつ（設定で 10・20・30枚）。多い日も「つづける」で 少しずつ。',
    '画面の くずれを 直しました：肉球と バーの位置、長い ことば、小さい画面、2本指で ズームしても くずれません。',
  ],
  pose: 'cheer',
}
