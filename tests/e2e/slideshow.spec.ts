import { expect, test, type Page } from '@playwright/test'

// 自動再生 on iPhone 15 WebKit, with short silent clips and a stubbed
// device voice.

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('kotoba-bridge:onboarded', '1'); localStorage.setItem('kb-release-seen', '9999.12.31')
    if (!localStorage.getItem('kb-slideshow')) localStorage.setItem('kb-slideshow', JSON.stringify({ pause: 1 }))
    // The device voice "speaks" instantly, like a very short utterance.
    if ('speechSynthesis' in window) {
      speechSynthesis.speak = (u: SpeechSynthesisUtterance) => void setTimeout(() => u.onend?.(new Event('end') as SpeechSynthesisEvent), 50)
    }
  })
  // Every clip is 0.3 s of silence, so a step lasts about its pause (1 s).
  await page.route('**/audio/**/*.mp3', (r) => r.fulfill({ path: 'tests/e2e/fixtures/silence.mp3', contentType: 'audio/mpeg' }))
})

const cardsSnapshot = (page: Page) =>
  page.evaluate(
    () =>
      new Promise<string>((resolve) => {
        const req = indexedDB.open('kotoba-bridge')
        req.onsuccess = () => {
          const db = req.result
          const tx = db.transaction(['cards', 'logs'], 'readonly')
          const cards = tx.objectStore('cards').getAll()
          const logs = tx.objectStore('logs').getAll()
          tx.oncomplete = () => resolve(JSON.stringify({ cards: cards.result, logs: logs.result }))
        }
      }),
  )

test('plays word → meaning → example → meaning, pauses, skips; boxes unchanged', async ({ page }) => {
  await page.goto('./?demo=1#/words')
  await expect(page.getByTestId('slideshow')).toBeVisible()
  await page.waitForTimeout(300)
  await page.screenshot({ path: 'docs/screens/17-words-slideshow-button.png' })
  const before = await cardsSnapshot(page)

  await page.getByTestId('slideshow').click()
  await expect(page.getByTestId('ss-counter')).toHaveText('1 / 30')
  await expect(page.getByTestId('ss-face')).toHaveText('単語')
  await expect(page.getByTestId('ss-card')).toContainText('哪')
  await page.waitForTimeout(700) // let the screen finish sliding in
  await page.screenshot({ path: 'docs/screens/18-slideshow.png' })

  await page.getByTestId('ss-play').click()
  const face = page.getByTestId('ss-face')
  await expect(face).toHaveText('意味', { timeout: 12_000 })
  await expect(page.getByTestId('ss-card')).toContainText('どこの国の人')
  await expect(face).toHaveText('例文', { timeout: 12_000 })
  await expect(page.getByTestId('ss-card')).toContainText('你')
  await expect(face).toHaveText('例文の意味', { timeout: 12_000 })
  await expect(page.getByTestId('ss-card')).toContainText('あなたはどこの国の人ですか')
  await expect(page.getByTestId('ss-counter')).toHaveText('2 / 30', { timeout: 12_000 })
  await expect(face).toHaveText('単語')

  // Pause holds the card.
  await page.getByTestId('ss-play').click()
  await expect(page.getByTestId('ss-play')).toHaveAttribute('aria-label', '再生')
  const held = await face.textContent()
  await page.waitForTimeout(2500)
  await expect(face).toHaveText(held!)
  await expect(page.getByTestId('ss-counter')).toHaveText('2 / 30')

  // Next and previous word.
  await page.getByTestId('ss-next').click()
  await expect(page.getByTestId('ss-counter')).toHaveText('3 / 30')
  await expect(face).toHaveText('単語')
  await page.getByTestId('ss-prev').click()
  await expect(page.getByTestId('ss-counter')).toHaveText('2 / 30')

  // Listening never changes boxes or writes review logs.
  expect(await cardsSnapshot(page)).toBe(before)
  await page.getByTestId('close').click()
  await expect(page).toHaveURL(/#\/words$/)
})

test('settings sheet: 日→中, due range, shuffle', async ({ page }) => {
  await page.goto('./?demo=1#/slideshow')
  await page.getByTestId('ss-settings').click()
  await expect(page.getByTestId('ss-sheet')).toBeVisible()
  await page.waitForTimeout(500)
  await page.screenshot({ path: 'docs/screens/19-slideshow-settings.png' })
  await page.getByTestId('ss-dir-ja').click()
  await page.getByTestId('ss-range-due').click()
  await page.getByTestId('ss-done').click()
  await expect(page.getByTestId('ss-sheet')).toBeHidden()
  // Demo data: the first two words are due today.
  await expect(page.getByTestId('ss-counter')).toHaveText('1 / 2')
  await expect(page.getByTestId('ss-face')).toHaveText('意味')

  await page.getByTestId('ss-shuffle').click()
  await expect(page.getByTestId('ss-shuffle')).toHaveAttribute('aria-pressed', 'true')
  await expect(page.getByTestId('ss-counter')).toHaveText('1 / 2')

  // Saved for next time.
  await page.reload()
  await expect(page.getByTestId('ss-counter')).toHaveText('1 / 2')
  await expect(page.getByTestId('ss-face')).toHaveText('意味')
})

test('empty range shows a way out', async ({ page }) => {
  await page.goto('./#/slideshow')
  await page.getByTestId('ss-settings').click()
  await page.getByTestId('ss-range-wrong').click()
  await page.getByTestId('ss-done').click()
  await expect(page.getByTestId('ss-empty')).toContainText('この範囲の単語はまだありません')
})

test('leaving the player stops playback', async ({ page }) => {
  await page.goto('./#/slideshow')
  await page.getByTestId('ss-play').click()
  await expect(page.getByTestId('ss-play')).toHaveAttribute('aria-label', '一時停止')
  await page.getByTestId('close').click()
  await expect(page).toHaveURL(/#\/words$/)
  await page.waitForTimeout(2500)
  await expect(page.locator('.slideshow')).toHaveCount(0)
})
