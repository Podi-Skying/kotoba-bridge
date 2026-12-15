import { expect, test, type Page } from '@playwright/test'

// 輪播 as one continuous audio file per chunk of words: the cards follow
// the file's playback time, also after seeking, across chunks, and while
// the page is hidden (app in the background / screen locked).

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('kotoba-bridge:onboarded', '1'); localStorage.setItem('kb-release-seen', '9999.12.31')
    localStorage.setItem('kb-slideshow', JSON.stringify({ pause: 1 }))
  })
  await page.route('**/audio/**/*.mp3', (r) => r.fulfill({ path: 'tests/e2e/fixtures/silence.mp3', contentType: 'audio/mpeg' }))
})

type Cue = [number, number, number]
const audio = (page: Page) => page.locator('audio[data-testid="ss-audio"]')
const cues = async (page: Page): Promise<Cue[]> => JSON.parse((await audio(page).getAttribute('data-cues')) ?? '[]')
const seek = (page: Page, t: number) => audio(page).evaluate((a: HTMLAudioElement, t) => (a.currentTime = t), t)

test('one file plays the steps; cards follow seeking', async ({ page }) => {
  await page.goto('./?demo=1#/slideshow')
  await expect(page.getByTestId('ss-note')).toContainText('画面をロックしても')
  await page.getByTestId('ss-play').click()
  await expect(audio(page)).toHaveAttribute('data-cues', /\[/)
  expect(await audio(page).evaluate((a: HTMLAudioElement) => a.src)).toMatch(/^blob:/)
  const list = await cues(page)
  // First chunk: 5 words, 4 steps each.
  expect(list).toHaveLength(20)
  expect(list[0]).toEqual([0, 0, 0])
  expect(await audio(page).evaluate((a: HTMLAudioElement) => a.duration)).toBeGreaterThan(list[19][2])

  // Plays by itself.
  await expect(page.getByTestId('ss-face')).toHaveText('意味', { timeout: 8000 })

  await page.getByTestId('ss-play').click() // pause
  await expect(page.getByTestId('ss-play')).toHaveAttribute('aria-label', '再生')

  // Seek into word 2's example.
  const ex = list.find(([w, s]) => w === 1 && s === 2)!
  await seek(page, ex[2] + 0.05)
  await expect(page.getByTestId('ss-counter')).toHaveText('2 / 30')
  await expect(page.getByTestId('ss-face')).toHaveText('例文')
  await expect(page.getByTestId('ss-card')).toContainText('美国人')
  // And back to word 1's meaning.
  await seek(page, list[1][2] + 0.05)
  await expect(page.getByTestId('ss-counter')).toHaveText('1 / 30')
  await expect(page.getByTestId('ss-face')).toHaveText('意味')

  // Next / previous jump inside the file.
  await page.getByTestId('ss-next').click()
  await expect(page.getByTestId('ss-counter')).toHaveText('2 / 30')
  expect(Math.abs((await audio(page).evaluate((a: HTMLAudioElement) => a.currentTime)) - list[4][2])).toBeLessThan(0.05)
  await page.getByTestId('ss-prev').click()
  await expect(page.getByTestId('ss-counter')).toHaveText('1 / 30')
})

test('keeps playing while hidden, then into the next file', async ({ page }) => {
  await page.goto('./?demo=1#/slideshow')
  await page.getByTestId('ss-play').click()
  await expect(audio(page)).toHaveAttribute('data-cues', /\[/)
  const list = await cues(page)
  // Near the end of the first file (word 5's last step).
  await seek(page, list[19][2])
  await expect(page.getByTestId('ss-counter')).toHaveText('5 / 30')

  // The app goes to the background: playback goes on.
  await page.evaluate(() => {
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' })
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => true })
    document.dispatchEvent(new Event('visibilitychange'))
  })
  await expect(page.getByTestId('ss-play')).toHaveAttribute('aria-label', '一時停止')
  // The next file (words 6-15) starts by itself when this one ends.
  await expect(page.getByTestId('ss-counter')).toHaveText('6 / 30', { timeout: 10_000 })
  await expect.poll(async () => (await cues(page))[0]?.[0]).toBe(5)
  await expect(page.getByTestId('ss-play')).toHaveAttribute('aria-label', '一時停止')
  await page.evaluate(() => {
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' })
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => false })
    document.dispatchEvent(new Event('visibilitychange'))
  })
  await page.getByTestId('ss-play').click()
  await expect(page.getByTestId('ss-play')).toHaveAttribute('aria-label', '再生')
})

test('the system pausing the audio (a call, AirPods out) shows as paused', async ({ page }) => {
  await page.goto('./?demo=1#/slideshow')
  await page.getByTestId('ss-play').click()
  await expect(audio(page)).toHaveAttribute('data-cues', /\[/)
  await expect(page.getByTestId('ss-play')).toHaveAttribute('aria-label', '一時停止')
  await audio(page).evaluate((a: HTMLAudioElement) => a.pause())
  await expect(page.getByTestId('ss-play')).toHaveAttribute('aria-label', '再生')
  // Play again from the app.
  await page.getByTestId('ss-play').click()
  await expect(page.getByTestId('ss-play')).toHaveAttribute('aria-label', '一時停止')
  expect(await audio(page).evaluate((a: HTMLAudioElement) => a.paused)).toBe(false)
})

test('clips that cannot load fall back to clip-by-clip playback', async ({ page }) => {
  await page.route('**/audio/**/*.mp3', (r) => r.abort())
  await page.addInitScript(() => {
    if ('speechSynthesis' in window) speechSynthesis.speak = (u: SpeechSynthesisUtterance) => void setTimeout(() => u.onend?.(new Event('end') as SpeechSynthesisEvent), 50)
  })
  await page.goto('./?demo=1#/slideshow')
  await expect(page.getByTestId('ss-note')).toHaveText('聞き流しは復習にはカウントされません')
  await page.getByTestId('ss-play').click()
  await expect(page.getByTestId('ss-face')).toHaveText('意味', { timeout: 8000 })
})

test('くりかえし: after the last word it starts again and keeps playing', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('kb-slideshow', JSON.stringify({ pause: 1, range: 'due' })))
  await page.goto('./?demo=1#/slideshow')
  const loop = page.getByTestId('ss-loop')
  await expect(loop).toHaveAttribute('aria-pressed', 'false')
  await loop.click()
  await expect(loop).toHaveAttribute('aria-pressed', 'true')
  await expect(loop).toHaveAttribute('aria-label', 'くりかえし オン')
  expect(JSON.parse((await page.evaluate(() => localStorage.getItem('kb-slideshow')))!).loop).toBe(true)
  await page.getByTestId('ss-play').click()
  await expect(audio(page)).toHaveAttribute('data-cues', /\[/)
  const total = (await page.getByTestId('ss-counter').textContent())!.split(' / ')[1]
  const list = await cues(page)
  await seek(page, list[list.length - 1][2])
  await expect(page.getByTestId('ss-counter')).toHaveText(`${total} / ${total}`)
  // The file ends: back to the first word, still playing.
  await expect(page.getByTestId('ss-counter')).toHaveText(`1 / ${total}`, { timeout: 10_000 })
  await expect(page.getByTestId('ss-play')).toHaveAttribute('aria-label', '一時停止')
  await expect(page.getByTestId('ss-ended')).toBeHidden()
  await page.waitForTimeout(300)
  await page.screenshot({ path: 'docs/screens/33-slideshow-loop.png' })
})
