# Release notes (更新のおしらせ)

After an update, the app shows one short note, 「新しくなったよ」, the next
time the learner opens the home screen. This file is the process for it.

## The rule

- There is only ever **one** note: the latest. It lives in
  `src/data/release.ts` (`RELEASE`). Each new note replaces the old one.
  A learner who missed a note never gets a pile of them: she sees only
  the newest.
- The note shows once per version, on the home screen only (never over a
  quiz, a recording or 自動再生), after the screen has settled.
  Tapping 「OK」, the backdrop or leaving the page marks it as seen
  (`localStorage` key `kb-release-seen`).
- A new install never sees it: finishing the first-run tour marks the
  current version as seen.
- Settings → 使い方 → 「更新のおしらせ」 opens the latest note again.
- The app itself updates by itself: the service worker is
  `registerType: 'autoUpdate'`, so the new version is used on the next
  open without a banner.

## When you ship something the learner should know about

1. Edit `src/data/release.ts`:
   - `version`: today's date as `YYYY.MM.DD` (add `.2` for a second note
     on the same day). It must be newer than the last one.
   - `date`: the same date in Japanese, e.g. `2026年12月15日`.
   - `bullets`: 1 to 4 short, friendly Japanese lines (70 characters at
     most each), about what she can now do, not how it was built.
   - `pose`: optionally a そら pose (`cheer`, `wave`, `point`, ...).
2. Run `npx vitest run tests/unit/release.test.ts` (it checks the format).
3. Commit and push as usual.

Bug fixes and invisible changes need no note: leave `release.ts` alone and
nothing is shown.
