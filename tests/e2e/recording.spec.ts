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
          return { getTracks: () => [{ stop() {} }] }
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

test('record, listen, save, reload, record again, delete; boxes untouched', async ({ page }) => {
  await page.goto('./?demo=1#/word/L05-W01')
  await page.getByTestId('rec-toggle').click()
  await expect(page.getByTestId('rec-toggle')).toHaveAttribute('aria-expanded', 'true')
  const before = await progress(page)
  await expect(page.getByTestId('rec-status-word')).toHaveText('まだ録音していません')

  await page.getByTestId('rec-start-word').click()
  await expect(page.getByTestId('rec-status-word')).toHaveText('録音中…')
  await expect(page.getByTestId('rec-time-word')).toContainText('/ 0:15')
  await page.waitForTimeout(1200)
  await page.getByTestId('rec-status-word').scrollIntoViewIfNeeded()
  await page.screenshot({ path: 'docs/screens/26-recording.png' })
  await page.getByTestId('rec-stop-word').click()
  await expect(page.getByTestId('rec-status-word')).toContainText('録音しました（まだ保存していません）')
  expect(await page.evaluate(() => (window as unknown as { __recorded: string[] }).__recorded)).toEqual(['audio/mp4'])

  await expect(page.getByTestId('rec-play-word')).toBeVisible()
  await page.getByTestId('rec-play-word').click()
  await page.getByTestId('rec-save-word').click()
  await expect(page.getByTestId('rec-status-word')).toContainText('保存しました')
  await page.getByTestId('rec-status-word').scrollIntoViewIfNeeded()
  await page.screenshot({ path: 'docs/screens/27-recording-saved.png' })

  // Survives a reload, with the real format kept.
  await page.reload()
  await page.getByTestId('rec-toggle').click()
  await expect(page.getByTestId('rec-status-word')).toContainText('保存しました')
  const stored = await page.evaluate(
    () =>
      new Promise<{ mimeType: string; saved: boolean; bytes: number; data: ArrayBuffer }[]>((resolve) => {
        const req = indexedDB.open('kotoba-bridge-recordings')
        req.onsuccess = () => {
          const g = req.result.transaction('recordings').objectStore('recordings').getAll()
          g.onsuccess = () => resolve(g.result.map((r: { data: ArrayBuffer }) => ({ ...r, data: undefined, dataBytes: r.data.byteLength })))
        }
      }),
  )
  expect(stored).toHaveLength(1)
  expect(stored[0]).toMatchObject({ mimeType: 'audio/mp4', saved: true })
  expect(stored[0].bytes).toBeGreaterThan(4000)

  // The sentence is a separate recording.
  await expect(page.getByTestId('rec-status-sentence')).toHaveText('まだ録音していません')

  // Record again: a new draft.
  await page.getByTestId('rec-again-word').click()
  await page.waitForTimeout(600)
  await page.getByTestId('rec-stop-word').click()
  await expect(page.getByTestId('rec-status-word')).toContainText('まだ保存していません')

  page.once('dialog', (d) => d.accept())
  await page.getByTestId('rec-delete-word').click()
  await expect(page.getByTestId('rec-status-word')).toHaveText('まだ録音していません')

  expect(await progress(page)).toBe(before) // recording never changes boxes or logs
})

test('leaving the page while recording keeps what was recorded as a draft', async ({ page }) => {
  await page.goto('./?demo=1#/word/L05-W02')
  await page.getByTestId('rec-toggle').click()
  await page.getByTestId('rec-start-sentence').click()
  await expect(page.getByTestId('rec-status-sentence')).toHaveText('録音中…')
  await expect(page.getByTestId('rec-time-sentence')).toContainText('/ 0:30')
  await page.waitForTimeout(800)
  await page.evaluate(() => (location.hash = '#/words'))
  await expect(page.getByTestId('word-list')).toBeVisible()
  await page.evaluate(() => (location.hash = '#/word/L05-W02'))
  await page.getByTestId('rec-toggle').click()
  await expect(page.getByTestId('rec-status-sentence')).toContainText('まだ保存していません')
})

test('microphone denied: iPhone help appears; a quick tap gives "no sound"', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('test-deny-mic', '1'))
  await page.goto('./?demo=1#/word/L05-W03')
  await page.getByTestId('rec-toggle').click()
  await page.getByTestId('rec-start-word').click()
  await expect(page.getByTestId('rec-status-word')).toContainText('マイクが使えません')
  await expect(page.getByTestId('rec-help-word')).toContainText('「設定」')
  await page.getByTestId('rec-help-word').scrollIntoViewIfNeeded()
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
  await page.getByTestId('rec-toggle').click()
  await expect(page.getByTestId('rec-status-word')).toContainText('このブラウザでは録音できません')
  await expect(page.getByTestId('rec-start-word')).toHaveCount(0)
})

test('お手本の声: my own recording replaces the AI voice when chosen (slow stays AI)', async ({ page }) => {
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
  await page.getByTestId('rec-toggle').click()
  await expect(page.getByTestId('voice-ai-word')).toHaveAttribute('aria-checked', 'true')

  // Chosen, but nothing saved yet: AI voice, with a hint.
  await page.getByTestId('voice-own-word').click()
  await expect(page.getByTestId('voice-hint-word')).toContainText('AI の声で再生します')

  await page.getByTestId('rec-start-word').click()
  await page.waitForTimeout(500)
  await page.getByTestId('rec-stop-word').click()
  await page.getByTestId('rec-save-word').click()
  await expect(page.getByTestId('voice-hint-word')).toContainText('自分の声が流れます')

  const before = (await played()).length
  await page.getByTestId('pair-card').getByTestId('speak').click()
  await expect.poll(async () => (await played()).slice(before)).toEqual([expect.stringMatching(/^blob:/)])
  // The example is a separate choice: still the AI clip.
  await page.locator('.slip').getByTestId('speak').click()
  await expect.poll(async () => (await played()).at(-1)).toMatch(/audio\/zh\/L05-W05-ex\.mp3$/)
  // Slow is always the AI slow clip.
  await page.getByTestId('pair-card').getByTestId('speak-slow').click()
  await expect.poll(async () => (await played()).at(-1)).toMatch(/L05-W05-slow\.mp3$/)
  // Back to AI.
  await page.getByTestId('voice-ai-word').click()
  await page.getByTestId('pair-card').getByTestId('speak').click()
  await expect.poll(async () => (await played()).at(-1)).toMatch(/audio\/zh\/L05-W05\.mp3$/)
  await page.getByTestId('rec-word').scrollIntoViewIfNeeded()
  await page.screenshot({ path: 'docs/screens/31-own-voice.png' })
})

test('Settings: 発音の再生 default; a study card opens the recorder', async ({ page }) => {
  await page.goto('./?demo=1#/settings')
  await expect(page.getByTestId('voice-default-ai')).toHaveAttribute('aria-checked', 'true')
  await page.getByTestId('voice-default-own').click()
  expect(await page.evaluate(() => localStorage.getItem('kb-voice-default'))).toBe('own')
  await page.goto('./?demo=1#/word/L05-W06')
  await page.getByTestId('rec-toggle').click()
  await expect(page.getByTestId('voice-own-word')).toHaveAttribute('aria-checked', 'true')

  // The study card has its own 録音 button next to the speakers.
  await page.goto('./?demo=1#/learn')
  await page.getByTestId('rec-open-word').click()
  await expect(page.getByTestId('rec-sheet')).toBeVisible()
  await expect(page.getByTestId('rec-start-word')).toBeVisible()
  await page.waitForTimeout(400)
  await page.screenshot({ path: 'docs/screens/32-study-card-recorder.png' })
  await page.getByTestId('rec-sheet-done').click()
  await expect(page.getByTestId('rec-sheet')).toHaveCount(0)
  await expect(page.getByTestId('learn-next')).toBeVisible()
})
