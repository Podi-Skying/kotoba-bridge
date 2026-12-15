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
  version: '2026.12.15.2',
  date: '2026年12月15日',
  bullets: [
    '自分の録音を お手本の声にできます。単語ごと・例文ごとに「AI ／ 自分の声」をえらべます（設定でまとめて変更も）。',
    '学習カードと「自動再生」からも すぐ録音できます。「自動再生」に「くりかえし」ボタンを追加しました。',
    '単語ページの「記録」を、ひと目でわかる短い表示にしました。ボタンの表示くずれも直しました。',
  ],
  pose: 'cheer',
}
