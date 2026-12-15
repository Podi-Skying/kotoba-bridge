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

## そら先生 art and app icon

The welcome tour and the feedback lines show そら先生, the white cat
teacher. Put the art files in `public/art/` (see `public/art/README.md`
for the exact names). Until a file exists, the tour shows a paper
placeholder and the feedback lines show text only. Put the app icon source
in `public/art/icon-source.png` and run `npm run icons`.

## Pronunciation audio

The app plays a pre-made clip for each word, word example and grammar
example when one exists, and the iPhone's own Chinese voice otherwise.
The 🐢 button plays the slow clip, or the device voice at a slow rate.

- Clips: `public/audio/zh/<id>.mp3` and `<id>-slow.mp3` (mono mp3, cached for offline use).
- List: `public/audio/manifest.json`, with `source` set to `tts` or `human` for each clip.
- Clip ids: `L05-W01` (word), `L05-W01-ex` (its example), `L05-P1-ex1` (grammar example).

### Natural TTS (Azure)

1. Put the key in `.env.local`, which git ignores:

   ```
   AZURE_SPEECH_KEY=...
   AZURE_SPEECH_REGION=japaneast
   ```

2. Preview, then generate:

   ```bash
   npm run audio:gen -- --dry-run
   ```

   ```bash
   npm run audio:gen
   ```

   It creates only missing clips and never replaces a `human` clip. Use `--force` to regenerate TTS clips, `--only <ids>` for some, and set `AZURE_SPEECH_VOICE` to change the voice (default `zh-CN-XiaoxiaoNeural`).
3. To fix a misread character, add SSML for that clip id to `scripts/audio-overrides.json`.
4. The slideshow (自動再生) also reads each Japanese meaning. Those clips live in `public/audio/ja/` (ids ending in `-ja`) and are made with `npm run audio:gen -- --lang ja` (default voice `ja-JP-NanamiNeural`, `AZURE_SPEECH_VOICE_JA` to change it; no slow clips).

### Push notifications (worker/)

`worker/` is a Cloudflare Worker (`kotoba-bridge-push`, https://kotoba-bridge-push.kotoba-bridge.workers.dev) that sends そら's daily reminder with Web Push. It uses WebCrypto only, no libraries (RFC 8291 encryption, RFC 8292 VAPID), stores one record per iPhone in KV (key: a hash of the push endpoint), and runs every 15 minutes. It accepts requests only from `https://podi-skying.github.io` and only push service endpoints (Apple, Google, Mozilla, Microsoft).

What it keeps: the anonymous push subscription, reminder time, time zone, and review counts for 7 days with up to 3 words (hanzi + pinyin). No name, email or Google account. Records expire 60 days after the app last refreshed them; `/unsubscribe` and a 404/410 from the push service delete them.

- Keys: `node worker/gen-vapid.mjs` once. The private key stays in the git-ignored `worker/.vapid.json` and is set only with `wrangler secret put VAPID_PRIVATE_JWK`. The public key is in `worker/wrangler.toml` and `src/push/push.ts`.
- Deploy: `cd worker && npx wrangler deploy`.
- On iPhone, push works only in the app added to the Home Screen, on iOS 16.4 or later.

### Calendar reminders

`public/calendar/reminder-HHMM.ics` holds one daily calendar reminder for each time the app offers (every 30 minutes). They are plain files, so iPhone Calendar can open them from Safari. After changing the text in `src/core/ics.ts`, run `node scripts/gen-ics.mjs` (Node 23.6 or later, which runs TypeScript directly).

### Human recordings

1. `npm run audio:sheet` writes `docs/recording-sheet.md` (and `.csv`) with the file name for each line.
2. Record with Voice Memos, name each file as listed (for example `L05-W01.m4a`), and put the files in `recordings/`. git ignores that folder.
3. `npm run audio:import` (needs `ffmpeg`) trims silence, evens out loudness, writes the mp3 clips and marks them `human`. Without a `-slow` recording, the slow clip is made from the normal one.

The converted clips are published with the site, so record only voices whose owner agrees to that.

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

- **GitHub Pages** (chosen): `.github/workflows/pages.yml` runs the tests, builds with `BASE_PATH=/kotoba-bridge/` and deploys on every push to `main`. It needs a public repository on a free plan, and Pages source set to GitHub Actions.
- **Cloudflare Pages / Netlify**: work with a private repository. Build command `npm run build`, output folder `dist`. Leave `BASE_PATH` unset.

Check the sub-path build locally with `BASE_PATH=/kotoba-bridge/ npm run test:e2e`, and the deployed site with `npx playwright test --config playwright.live.config.ts`.

## Install on iPhone

Live site: https://podi-skying.github.io/kotoba-bridge/

### 日本語

1. iPhone の **Safari** で上のアドレスを開きます（Chrome などではなく Safari）。
2. 画面下の **共有ボタン**（四角から上向き矢印）をタップします。
3. **「ホーム画面に追加」** をタップします。見つからないときは、メニューを下にスクロールしてください。
4. 名前が「ことば」になっていることを確認して、右上の **「追加」** をタップします。
5. これからはホーム画面の「ことば」アイコンから開きます。一度開けば、インターネットがなくても使えます。

注意：ホーム画面のアイコンを削除したり、Safari のWebサイトデータを消去したりすると、学習の記録も消えます。ときどき 設定 →「書き出す」でバックアップしてください。

### 繁體中文

1. 在 iPhone 上用 **Safari** 打開上面的網址（不要用 Chrome 等其他瀏覽器）。
2. 點畫面下方的 **分享按鈕**（方框加向上箭頭）。
3. 點 **「加入主畫面」**。如果沒看到，把選單往下滑。
4. 確認名稱是「ことば」，點右上角的 **「新增」**。
5. 之後從主畫面的「ことば」圖示打開。打開過一次後，沒有網路也能用。

注意：刪除主畫面圖示，或清除 Safari 網站資料，學習紀錄也會一起消失。請不時到 設定 →「書き出す」備份一次。

## Layout

- `src/core/` – pure logic (scheduler, practice, content, backup), unit-tested.
- `src/screens/`, `src/ui/` – the interface.
- `src/store.ts` – IndexedDB progress.
- `src/content/lesson05.json` – lesson content (read-only).
- `ios-archive/` – the earlier native SwiftUI version, kept for reference.
