# ことばブリッジ (Kotoba Bridge)

A web app (PWA) that teaches Mandarin Chinese to a Japanese speaker with
paper flash-card pairs: Chinese on the left, Japanese on the right, a red →
and a blue ← between them. It runs on iPhone Safari, works offline, and is
added to the Home Screen like an app. There is no backend and no account.

Current content: textbook Lesson 5 (她的日语怎么样？). That is 30 words and 4
question-word grammar cards. All Japanese glosses and example sentences are
our own.

## What it does

- **New words** (5 a day by default):
  1. Look at each card pair and listen to it.
  2. Play the matching game (practice only).
  3. Take a choice test in both directions: 中→日 and 日→中.

  Each direction is its own card. A direction goes into Box 1 only after it
  passes the test.
- **Daily review**: only cards due today, shuffled; cards answered today are
  excluded. A wrong answer drops the card one box and makes it due tomorrow;
  it is requeued at the end of the round for practice, and practice never
  changes boxes.
- **Leitner boxes**: 7 boxes with intervals of 1/2/4/8/16/32/64 days. After a
  lapse, a later correct answer restores the original box. Dates are calendar
  days in the device time zone, so they stay correct across DST.
- **Settings**:
  - 简体/繁體 switch
  - daily new-word limit
  - audio autoplay and voice
  - backup and restore of progress as one JSON file

## Develop

```bash
npm install
npm run dev
```

## Test

```bash
npm test
```

```bash
npx playwright install webkit chromium
```

```bash
npm run test:e2e
```

- `npm test` runs the Vitest unit tests for the scheduler, dates, matching, test queue and backup.
- `npx playwright install` is needed once, before the first end-to-end run.
- `npm run test:e2e` runs the Playwright smoke tests on iPhone 15 emulation (WebKit) and writes screenshots to `docs/screens/`.

## Build and deploy

```bash
npm run build
```

The output in `dist/` is static files. Host it on any static host.

The base path is configurable. Set `BASE_PATH` when the app lives under a sub-path:

```bash
BASE_PATH=/kotoba-bridge/ npm run build
```

- **GitHub Pages**: needs a public repository on a free plan. Use `BASE_PATH=/<repo-name>/`.
- **Cloudflare Pages / Netlify**: work with a private repository. Build command `npm run build`, output folder `dist`. Leave `BASE_PATH` unset.

Hosting is not set up yet.

## Install on iPhone

Open the site in Safari, tap Share, then **ホーム画面に追加** (Add to Home Screen).

Progress is stored in that web app's IndexedDB. Deleting the Home Screen icon
or clearing Safari website data erases it, so export a backup from 設定
from time to time.

## Layout

- `src/core/` – pure logic (scheduler, practice, content, backup), unit-tested.
- `src/screens/`, `src/ui/` – the interface.
- `src/store.ts` – IndexedDB progress.
- `src/content/lesson05.json` – lesson content (read-only).
- `ios-archive/` – the earlier native SwiftUI version, kept for reference.
