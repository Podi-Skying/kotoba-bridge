import { expect, test, type Page } from '@playwright/test'

// 発音れんしゅう on iPhone 15 WebKit with a fake microphone: getUserMedia
// and MediaRecorder are replaced by stand-ins that produce audio/mp4 data.

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('kotoba-bridge:onboarded', '1'); localStorage.setItem('kb-release-seen', '9999.12.31')
    if ('speechSynthesis' in window) speechSynthesis.speak = () => {}
    const w = window as unknown as { __deny?: boolean; __recorded?: string[] }
    w.__recorded = []
    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: {
        getUserMedia: async () => {
          if (localStorage.getItem('test-deny-mic')) throw new DOMException('denied', 'NotAllowedError')
          if (localStorage.getItem('test-busy-error')) throw new DOMException('in use', 'NotReadableError')
          // test-muted: a FaceTime call holds the microphone, so iOS hands over a muted track.
          const track = Object.assign(new EventTarget(), { muted: !!localStorage.getItem('test-muted'), readyState: 'live', stop() {} })
          return { getTracks: () => [track], getAudioTracks: () => [track] }
        },
      },
    })
    class FakeRecorder extends EventTarget {
      static isTypeSupported = (t: string) => t === 'audio/mp4'
      state = 'inactive'
      mimeType: string
      ondataavailable: ((e: { data: Blob }) => void) | null = null
      onstop: (() => void) | null = null
      onerror: (() => void) | null = null
      private t = 0
      constructor(_s: unknown, o?: { mimeType?: string }) {
        super()
        this.mimeType = o?.mimeType ?? ''
        w.__recorded!.push(this.mimeType)
      }
      start() {
        this.state = 'recording'
        this.t = window.setInterval(() => !localStorage.getItem('test-empty') && this.ondataavailable?.({ data: new Blob([new Uint8Array(4000)], { type: 'audio/mp4' }) }), 250)
      }
      requestData() {}
      stop() {
        clearInterval(this.t)
        this.state = 'inactive'
        // test-empty: the microphone gave no sound data.
        if (!localStorage.getItem('test-empty')) this.ondataavailable?.({ data: new Blob([new Uint8Array(4000)], { type: 'audio/mp4' }) })
        setTimeout(() => this.onstop?.(), 0)
      }
    }
    ;(window as unknown as { MediaRecorder: unknown }).MediaRecorder = FakeRecorder
  })
  await page.route('**/audio/**/*.mp3', (r) => r.abort())
})

const progress = (page: Page) =>
  page.evaluate(
    () =>
      new Promise<string>((resolve) => {
        const req = indexedDB.open('kotoba-bridge')
        req.onsuccess = () => {
          const tx = req.result.transaction(['cards', 'logs'], 'readonly')
          const c = tx.objectStore('cards').getAll()
          const l = tx.objectStore('logs').getAll()
          tx.oncomplete = () => resolve(JSON.stringify([c.result, l.result]))
        }
      }),
  )

const state = (page: Page, kind: string) => page.getByTestId(`rec-${kind}`)

test('inline: record, play mine, save, A/B, record again, delete with undo; boxes untouched', async ({ page }) => {
  await page.goto('./?demo=1#/word/L05-W01')
  await expect(state(page, 'word')).toHaveAttribute('data-state', 'idle')
  // The demo data is written in the background: wait until it is all there.
  await expect.poll(async () => JSON.parse(await progress(page))[0].length).toBe(12)
  const before = await progress(page)
  // No sheet, no extra panel: the 録音 button sits right under the card.
  await expect(page.getByTestId('pair-card').getByTestId('rec-start-word')).toBeVisible()
  await expect(page.locator('.slip').getByTestId('rec-start-sentence')).toBeVisible()

  await page.getByTestId('rec-start-word').click()
  await expect(state(page, 'word')).toHaveAttribute('data-state', 'recording')
  await expect(page.getByTestId('rec-live-word')).toBeVisible()
  await expect(page.getByTestId('rec-time-word')).toContainText('/ 0:15')
  await page.waitForTimeout(1200)
  await page.waitForTimeout(400)
  await page.screenshot({ path: 'docs/screens/26-recording.png' })
  await page.getByTestId('rec-stop-word').click()
  await expect(state(page, 'word')).toHaveAttribute('data-state', 'recorded')
  await expect(page.getByTestId('rec-status-word')).toHaveText('まだ保存していません')
  expect(await page.evaluate(() => (window as unknown as { __recorded: string[] }).__recorded)).toEqual(['audio/mp4'])
  for (const id of ['rec-play-word', 'rec-save-word', 'rec-again-word', 'rec-delete-word']) await expect(page.getByTestId(id)).toBeVisible()
  // One row of controls.
  const tops = await page.getByTestId('rec-word').locator('.rec-controls > button').evaluateAll((bs) => new Set(bs.map((b) => Math.round(b.getBoundingClientRect().top))).size)
  expect(tops).toBe(1)

  await page.getByTestId('rec-play-word').click()
  await page.getByTestId('rec-save-word').click()
  await expect(state(page, 'word')).toHaveAttribute('data-state', 'saved')
  await expect(page.getByTestId('rec-play-word')).toContainText('自分の声')
  await page.waitForTimeout(400)
  await page.screenshot({ path: 'docs/screens/27-recording-saved.png' })

  // Survives a reload, with the real format kept.
  await page.reload()
  await expect(state(page, 'word')).toHaveAttribute('data-state', 'saved')
  const stored = await page.evaluate(
    () =>
      new Promise<{ mimeType: string; saved: boolean; bytes: number }[]>((resolve) => {
        const req = indexedDB.open('kotoba-bridge-recordings')
        req.onsuccess = () => {
          const g = req.result.transaction('recordings').objectStore('recordings').getAll()
          g.onsuccess = () => resolve(g.result.map((r: { data: ArrayBuffer }) => ({ ...r, data: undefined })))
        }
      }),
  )
  expect(stored).toHaveLength(1)
  expect(stored[0]).toMatchObject({ mimeType: 'audio/mp4', saved: true })
  expect(stored[0].bytes).toBeGreaterThan(4000)
  // The sentence is a separate recording.
  await expect(state(page, 'sentence')).toHaveAttribute('data-state', 'idle')

  // Record again: a new draft.
  await page.getByTestId('rec-again-word').click()
  await page.waitForTimeout(600)
  await page.getByTestId('rec-stop-word').click()
  await expect(state(page, 'word')).toHaveAttribute('data-state', 'recorded')

  // ✕ deletes at once, with 元に戻す.
  await page.getByTestId('rec-delete-word').click()
  await expect(state(page, 'word')).toHaveAttribute('data-state', 'idle')
  await expect(page.getByTestId('toast')).toContainText('削除しました')
  await page.getByTestId('toast-action').click()
  await expect(state(page, 'word')).toHaveAttribute('data-state', 'recorded')
  await page.getByTestId('rec-delete-word').click()
  await expect(state(page, 'word')).toHaveAttribute('data-state', 'idle')
  await page.waitForTimeout(5600)
  await page.reload()
  await expect(state(page, 'word')).toHaveAttribute('data-state', 'idle')

  expect(await progress(page)).toBe(before) // recording never changes boxes or logs
})

test('a FaceTime call holds the microphone: muted track or NotReadableError says so', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('test-muted', '1'))
  await page.goto('./?demo=1#/word/L05-W02')
  await page.getByTestId('rec-start-word').click()
  await page.waitForTimeout(500)
  await page.getByTestId('rec-stop-word').click()
  await expect(state(page, 'word')).toHaveAttribute('data-state', 'mic_busy')
  await expect(page.getByTestId('rec-status-word')).toHaveText('ほかのアプリ（通話など）がマイクを使っています。通話が終わってからもう一度ためしてね。')
  await page.waitForTimeout(400)
  await page.screenshot({ path: 'docs/screens/37-mic-busy.png' })

  await page.evaluate(() => {
    localStorage.removeItem('test-muted')
    localStorage.setItem('test-busy-error', '1')
  })
  await page.getByTestId('rec-start-word').click()
  await expect(state(page, 'word')).toHaveAttribute('data-state', 'mic_busy')

  // Call over: it records normally.
  await page.evaluate(() => localStorage.removeItem('test-busy-error'))
  await page.getByTestId('rec-start-word').click()
  await page.waitForTimeout(500)
  await page.getByTestId('rec-stop-word').click()
  await expect(state(page, 'word')).toHaveAttribute('data-state', 'recorded')
})

test('leaving the page while recording keeps what was recorded as a draft', async ({ page }) => {
  await page.goto('./?demo=1#/word/L05-W02')
  await page.getByTestId('rec-start-sentence').click()
  await expect(state(page, 'sentence')).toHaveAttribute('data-state', 'recording')
  await expect(page.getByTestId('rec-time-sentence')).toContainText('/ 0:30')
  await page.waitForTimeout(800)
  await page.evaluate(() => (location.hash = '#/words'))
  await expect(page.getByTestId('word-list')).toBeVisible()
  await page.evaluate(() => (location.hash = '#/word/L05-W02'))
  await expect(state(page, 'sentence')).toHaveAttribute('data-state', 'recorded')
})

test('microphone denied: iPhone help appears; a quick tap gives "no sound"', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('test-deny-mic', '1'))
  await page.goto('./?demo=1#/word/L05-W03')
  await page.getByTestId('rec-start-word').click()
  await expect(page.getByTestId('rec-status-word')).toContainText('マイクが使えません')
  await expect(page.getByTestId('rec-help-word')).toContainText('「設定」')
  await page.waitForTimeout(400)
  await page.screenshot({ path: 'docs/screens/28-recording-denied.png' })

  await page.evaluate(() => {
    localStorage.removeItem('test-deny-mic')
    localStorage.setItem('test-empty', '1')
  })
  await page.getByTestId('rec-start-word').click()
  await page.getByTestId('rec-stop-word').click()
  await expect(page.getByTestId('rec-status-word')).toContainText('音が録れていませんでした')
})

test('a browser that cannot record says so', async ({ page }) => {
  await page.addInitScript(() => {
    delete (window as unknown as { MediaRecorder?: unknown }).MediaRecorder
  })
  await page.goto('./?demo=1#/word/L05-W01')
  await expect(page.getByTestId('rec-status-word')).toContainText('このブラウザでは録音できません')
  await expect(page.getByTestId('rec-start-word')).toHaveCount(0)
})

test('お手本の声: long-press the speaker to pick my own voice for this card (slow stays AI)', async ({ page }) => {
  await page.addInitScript(() => {
    const w = window as unknown as { __played: string[] }
    w.__played = []
    const orig = HTMLMediaElement.prototype.play
    HTMLMediaElement.prototype.play = function () {
      w.__played.push(this.src)
      return orig.call(this).catch(() => {})
    }
  })
  await page.goto('./?demo=1#/word/L05-W05')
  const played = () => page.evaluate(() => (window as unknown as { __played: string[] }).__played.slice())
  const speaker = page.getByTestId('pair-card').getByTestId('speak')
  // No segmented control on the card face.
  await expect(page.getByTestId('voice-own-word')).toHaveCount(0)

  // Right-click (long-press on iPhone) opens the menu; nothing saved yet says so.
  await speaker.click({ button: 'right' })
  await expect(page.getByTestId('voice-menu')).toBeVisible()
  await expect(page.getByTestId('voice-ai')).toHaveAttribute('aria-checked', 'true')
  await expect(page.getByTestId('voice-own')).toContainText('まだ録音がありません')
  await page.getByTestId('voice-own').click()
  await expect(page.getByTestId('voice-menu')).toHaveCount(0)

  await page.getByTestId('rec-start-word').click()
  await page.waitForTimeout(500)
  await page.getByTestId('rec-stop-word').click()
  await page.getByTestId('rec-save-word').click()
  await expect(speaker).toHaveClass(/own/)

  const before = (await played()).length
  await speaker.click()
  await expect.poll(async () => (await played()).slice(before)).toEqual([expect.stringMatching(/^blob:/)])
  // The example is a separate choice: still the AI clip.
  await page.locator('.slip').getByTestId('speak').click()
  await expect.poll(async () => (await played()).at(-1)).toMatch(/audio\/zh\/L05-W05-ex\.mp3$/)
  // Slow is always the AI slow clip.
  await page.getByTestId('pair-card').getByTestId('speak-slow').click()
  await expect.poll(async () => (await played()).at(-1)).toMatch(/L05-W05-slow\.mp3$/)
  // A/B: ▶自分の声 plays mine; back to AI from the menu.
  await speaker.click({ button: 'right' })
  await page.getByTestId('voice-ai').click()
  await expect(speaker).not.toHaveClass(/own/)
  await speaker.click()
  await expect.poll(async () => (await played()).at(-1)).toMatch(/audio\/zh\/L05-W05\.mp3$/)
  await page.waitForTimeout(400)
  await page.screenshot({ path: 'docs/screens/31-own-voice.png' })
})

test('Settings: 発音の再生 default and help; the study card records in place', async ({ page }) => {
  await page.goto('./?demo=1#/settings')
  await expect(page.getByTestId('voice-default-ai')).toHaveAttribute('aria-checked', 'true')
  await page.getByTestId('voice-default-own').click()
  expect(await page.evaluate(() => localStorage.getItem('kb-voice-default'))).toBe('own')
  await page.getByTestId('settings-rec-help').click()
  await expect(page.getByTestId('rec-help-sheet')).toContainText('長押し')
  await page.getByTestId('rec-help-sheet-close').click()

  await page.goto('./?demo=1#/learn')
  await page.getByTestId('rec-start-word').click()
  await expect(page.getByTestId('rec-live-word')).toBeVisible()
  await page.waitForTimeout(400)
  await page.getByTestId('rec-stop-word').click()
  await expect(page.getByTestId('rec-play-word')).toBeVisible()
  await expect(page.locator('.sheet-layer')).toHaveCount(0)
  await page.waitForTimeout(400)
  await page.screenshot({ path: 'docs/screens/32-study-card-recorder.png' })
  await expect(page.getByTestId('learn-next')).toBeVisible()
})

test('自動再生: 録音 pauses and opens the recorder under the card, no sheet', async ({ page }) => {
  await page.goto('./?demo=1#/slideshow')
  await page.getByTestId('ss-record').click()
  await expect(page.getByTestId('ss-rec')).toBeVisible()
  await expect(page.locator('.sheet-layer')).toHaveCount(0)
  await expect(page.getByTestId('ss-play')).toHaveAttribute('data-playing', 'false')
  await page.getByTestId('ss-rec').getByTestId('rec-start-word').click()
  await page.waitForTimeout(500)
  await page.getByTestId('rec-stop-word').click()
  await expect(page.getByTestId('ss-rec').getByTestId('rec-play-word')).toBeVisible()
  await page.waitForTimeout(400)
  await page.screenshot({ path: 'docs/screens/33-slideshow-recorder.png' })
  await page.getByTestId('ss-record').click()
  await expect(page.getByTestId('ss-rec')).toBeHidden()
})

test('。 never starts a line, and a long Japanese meaning gets room (中央公園 / セントラルパーク)', async ({ page }) => {
  await page.goto('./?demo=1#/words')
  await page.getByTestId('add-word').click()
  await page.getByTestId('wf-simplified').fill('中央公园')
  await page.getByTestId('wf-ja').fill('セントラルパーク')
  await expect(page.getByTestId('wf-pinyin')).not.toHaveValue('', { timeout: 15000 })
  await page.getByTestId('wf-example-toggle').click()
  await page.getByTestId('wf-exampleSimplified').fill('我们周末去中央公园散步吧。')
  await page.getByTestId('wf-exampleJa').fill('週末にセントラルパークへ散歩に行こう。')
  await page.getByTestId('wf-save').click()
  await expect(page.getByTestId('word-form')).toHaveCount(0)
  await page.locator('#app .pair').waitFor()

  // The Japanese never breaks inside セントラルパーク and gets at least 40% of the width.
  const m = await page.evaluate(() => {
    const pair = document.querySelector('#app .pair')!.getBoundingClientRect()
    const ja = document.querySelector('#app .pair .face.ja')!
    const kana = ja.querySelector('.kana-word')!
    const r = document.createRange()
    r.selectNodeContents(kana)
    return { share: ja.closest('.paper')!.getBoundingClientRect().width / pair.width, lines: r.getClientRects().length }
  })
  expect(m.lines).toBe(1)
  expect(m.share).toBeGreaterThanOrEqual(0.4)

  // No ruby line starts with punctuation, at any text size.
  for (const size of ['100%', '130%', '160%']) {
    await page.evaluate((s) => (document.documentElement.style.fontSize = s), size)
    const bad = await page.evaluate(() => {
      const out: string[] = []
      for (const ruby of document.querySelectorAll('#app .ruby')) {
        const cols = [...ruby.querySelectorAll<HTMLElement>('.rc')]
        cols.forEach((c, i) => {
          if (!c.classList.contains('punct') || i === 0) return
          const prev = cols[i - 1].getBoundingClientRect()
          if (c.getBoundingClientRect().top > prev.top + 4) out.push(c.textContent ?? '')
        })
      }
      return out
    })
    expect(bad, size).toEqual([])
  }
  await page.evaluate(() => (document.documentElement.style.fontSize = ''))
  await page.waitForTimeout(400)
  await page.screenshot({ path: 'docs/screens/38-long-japanese.png' })
})
