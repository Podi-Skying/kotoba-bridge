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
  version: '2026.12.16',
  date: '2026年12月16日',
  bullets: [
    '自分の単語カードを作れます。単語リストの「単語を追加」から。ピンインと繁體字は自動で入ります（直せます）。',
    '自分のカードは編集・削除ができます（削除のあと5秒は「元に戻す」）。教科書のカードは「非表示」にできます。',
    '自分のカードも、学習・復習・自動再生・Google 同期・バックアップに入ります。',
  ],
  pose: 'cheer',
}
