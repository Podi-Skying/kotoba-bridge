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
  version: '2026.12.16.2',
  date: '2026年12月16日',
  bullets: [
    '録音はカードの上でそのままできます。「録音」→「止める」→「自分」で聞きくらべ→「保存」。別の画面は開きません。',
    'スピーカーを長押しすると、そのカードのお手本を「AI の声／自分の声」から選べます。',
    '通話中（FaceTime など）でマイクが使えないときは、そう表示します。',
    '「。」が行の頭に来ないようにしました。長い日本語（セントラルパークなど）も読みやすくなりました。',
  ],
  pose: 'cheer',
}
