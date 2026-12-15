import { expect, test, type Page } from '@playwright/test'
import { mkdirSync } from 'node:fs'

// Smoke tests on iPhone 15 emulation (WebKit). Each test gets a fresh
// browser context, so IndexedDB starts empty unless ?demo seeds it.

const SCREENS = 'docs/screens'
mkdirSync(SCREENS, { recursive: true })
/** Screenshot once springs have settled and そら's art has loaded. */
async function shot(page: Page, name: string) {
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          [...document.querySelectorAll<HTMLElement>('[style*="translate"]')].filter((e) => e.style.translate || /translate3d/.test(e.style.transform)).length === 0 &&
          [...document.images].every((i) => i.complete) &&
          !document.querySelector('.sora[hidden] img'),
      ),
    )
    .toBe(true)
  await page.waitForTimeout(250)
  await page.screenshot({ path: `${SCREENS}/${name}.png` })
}

// Most tests start past the welcome tour; the tour has its own tests below.
test.beforeEach(async ({ page }, info) => {
  if (!info.title.includes('welcome')) await page.addInitScript(() => { localStorage.setItem('kotoba-bridge:onboarded', '1'); localStorage.setItem('kb-release-seen', '9999.12.31') })
})

test('home shows the core controls', async ({ page }) => {
  await page.goto('./')
  await expect(page.getByRole('heading', { name: 'ことばブリッジ' })).toBeVisible()
  await expect(page.getByTestId('due-count')).toHaveText('0')
  await expect(page.getByTestId('home-review')).toBeDisabled()
  await shot(page, '12-home-empty')
  await expect(page.getByTestId('home-learn')).toContainText('新しい単語（5語）')
  await expect(page.getByTestId('home-words')).toBeVisible()
})

test('new-word flow: pairs, matching, two-way test, cards created', async ({ page }) => {
  test.slow() // 30 steps, each waiting for its screen to settle
  await page.goto('./')
  await page.getByTestId('home-learn').click()
  await expect(page.getByTestId('pair-card')).toBeVisible()
  for (let i = 0; i < 5; i++) await page.getByTestId('learn-next').click()

  await expect(page.getByTestId('matching-title')).toBeVisible()
  // A wrong pair does not match.
  await page.getByTestId('tile-chinese-L05-W01').click()
  await page.getByTestId('tile-japanese-L05-W02').click()
  await expect(page.getByTestId('tile-chinese-L05-W01')).not.toHaveClass(/matched/)
  for (let n = 1; n <= 5; n++) {
    const id = `L05-W0${n}`
    await page.getByTestId(`tile-chinese-${id}`).click()
    await page.getByTestId(`tile-japanese-${id}`).click()
  }
  await page.getByTestId('matching-done').click()

  // Answer every question correctly: 5 words x 2 directions.
  for (let i = 0; i < 10; i++) {
    await expect(page.getByTestId('test-direction')).toBeVisible()
    await expect(page.locator('[data-testid^="option-"]')).toHaveCount(4)
    await page.getByTestId(`option-${await correctId(page)}`).click()
    await expect(page.getByTestId('verdict')).toBeVisible()
    await page.getByTestId('next').click()
  }
  await expect(page.getByTestId('learn-finish')).toBeVisible()
  await shot(page, '11-learn-done')
  await page.getByTestId('learn-finish').click()
  await expect(page.getByTestId('home-learn')).toContainText('今日 5/5')
  await expect(page.getByTestId('due-count')).toHaveText('0') // new cards are due tomorrow
})

test('review: due cards, wrong answer requeued as practice', async ({ page }) => {
  await page.goto('./?demo=1')
  await expect(page.getByTestId('due-count')).toHaveText('4')
  await page.getByTestId('home-review').click()
  await expect(page.getByTestId('test-direction')).toBeVisible()
  // Pick a wrong option on purpose.
  const wrong = page.locator('[data-testid^="option-"]:not([data-id="' + (await correctId(page)) + '"])').first()
  await wrong.click()
  await expect(page.getByTestId('verdict')).toContainText('残念')
  await page.getByTestId('next').click()
  for (let i = 0; i < 3; i++) {
    await page.getByTestId(`option-${await correctId(page)}`).click()
    await page.getByTestId('next').click()
  }
  // The missed card comes back as practice.
  await expect(page.locator('.badge.practice')).toBeVisible()
  await page.getByTestId(`option-${await correctId(page)}`).click()
  await page.getByTestId('next').click()
  await expect(page.getByTestId('review-finish')).toBeVisible()
  await expect(page.locator('.summary .score')).toHaveText('4枚中 3枚 正解')
  await page.getByTestId('review-finish').click()
  await expect(page.getByTestId('due-count')).toHaveText('0')
})

test('settings switch to traditional characters everywhere', async ({ page }) => {
  await page.goto('./')
  await page.getByTestId('settings').click()
  await page.getByTestId('script-traditional').click()
  await page.getByTestId('close').click()
  await expect(page.locator('.lesson-title')).toContainText('她的日語怎麼樣？')
})

test('screenshots for docs', async ({ page }) => {
  test.setTimeout(90_000) // many screens, each waits for its transition
  await page.goto('./?demo=1')
  await expect(page.getByTestId('due-count')).toHaveText('4')
  await shot(page, '1-home')

  await page.getByTestId('home-learn').click()
  await expect(page.getByTestId('pair-card')).toBeVisible()
  await shot(page, '2-pair-card')
  for (let i = 0; i < 5; i++) await page.getByTestId('learn-next').click()
  await page.getByTestId('tile-chinese-L05-W07').click()
  await page.getByTestId('tile-japanese-L05-W07').click()
  await page.getByTestId('tile-chinese-L05-W08').click()
  await shot(page, '3-matching')
  await page.getByTestId('close').click()

  await page.getByTestId('home-review').click()
  await expect(page.getByTestId('test-direction')).toBeVisible()
  await shot(page, '4-review')
  await page.locator('[data-testid^="option-"]:not([data-id="' + (await correctId(page)) + '"])').first().click()
  await shot(page, '5-review-answered')
  await page.getByTestId('close').click()

  await page.getByTestId('home-words').click()
  await shot(page, '6-word-list')
  await page.locator('.word-row').first().click()
  await shot(page, '10-word-detail')
  await page.getByTestId('close').click()
  await expect(page.locator('.word-row').first()).toBeVisible()
  await page.getByTestId('close').click()
  await expect(page.getByTestId('due-count')).toBeVisible()
  await page.evaluate(() => (location.hash = '#/settings'))
  await shot(page, '7-settings')
})

test('works offline after the first visit', async ({ page, context, browserName }) => {
  test.skip(browserName === 'webkit' && !!process.env.CI, 'service workers vary on CI WebKit')
  await page.goto('./')
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready
  })
  await page.reload() // let the service worker control the page
  await context.setOffline(true)
  await page.reload()
  await expect(page.getByRole('heading', { name: 'ことばブリッジ' })).toBeVisible()
  await context.setOffline(false)
})

/** The correct option id for the question on screen, read from the app's own markup. */
async function correctId(page: Page): Promise<string> {
  // Wait for the next question: the previous one is marked data-answered.
  return page.locator('.choice:not([data-answered])').getAttribute('data-answer') as Promise<string>
}

test.describe('pronunciation clips', () => {
  // Block the service worker so page.route sees the audio requests.
  test.use({ serviceWorkers: 'block' })

  test('plays a listed clip, slow clip on 🐢, device voice otherwise', async ({ page }) => {
    // Record what the app asks to play. Headless WebKit media loading is
    // unreliable, so play() is stubbed to succeed.
    await page.addInitScript(() => {
      const w = window as unknown as { played: string[] }
      w.played = []
      HTMLMediaElement.prototype.play = function () {
        w.played.push(new URL(this.src).pathname)
        return Promise.resolve()
      }
      speechSynthesis.speak = (u: SpeechSynthesisUtterance) => w.played.push(`tts:${u.text}:${u.rate}`)
    })
    await page.route('**/audio/manifest.json', (r) =>
      r.fulfill({ json: { version: 1, clips: { 'L05-W01': { source: 'tts' }, 'L05-W01-slow': { source: 'human' } } } }),
    )
    const played = () => page.evaluate(() => (window as unknown as { played: string[] }).played.slice())
    await page.goto('./#/word/L05-W01')
    // Let the autoplay (150 ms after opening) happen first so it cannot land after the taps.
    await expect.poll(async () => (await played()).length).toBeGreaterThan(0)
    const card = page.getByTestId('pair-card')
    await card.getByTestId('speak-slow').click()
    await card.getByTestId('speak').click()
    await expect.poll(async () => (await played()).at(-1)).toMatch(/\/audio\/zh\/L05-W01\.mp3$/)
    await card.getByTestId('speak-slow').click()
    await expect.poll(async () => (await played()).at(-1)).toMatch(/\/audio\/zh\/L05-W01-slow\.mp3$/)

    // L05-W02 has no clip in this manifest: the device voice is used instead.
    await page.goto('./#/word/L05-W02')
    await page.getByTestId('pair-card').getByTestId('speak-slow').click()
    await expect.poll(async () => (await played()).filter((p) => p.endsWith('.mp3')).some((p) => p.includes('L05-W02'))).toBe(false)
  })

  test('settings shows the voice download tip', async ({ page }) => {
    await page.goto('./#/settings')
    await expect(page.getByTestId('voice-tip')).toContainText('読み上げコンテンツ')
    await expect(page.getByTestId('voice-tip')).toContainText('プレミアム')
  })
})

test('welcome tour: first visit, 5 pages, shown once, reopened from settings', async ({ page }) => {
  await page.goto('./')
  for (let i = 1; i <= 5; i++) {
    await expect(page.getByTestId(`welcome-page-${i}`)).toBeVisible()
    await expect(page.getByTestId(`welcome-page-${i}`).locator('.sora')).toBeVisible()
    await shot(page, `welcome-${i}`)
    if (i < 5) await page.getByTestId('welcome-next').click()
  }
  await page.getByTestId('welcome-back').click()
  await expect(page.getByTestId('welcome-page-4')).toBeVisible()
  await page.getByTestId('welcome-next').click()
  await page.getByTestId('welcome-start').click()
  await expect(page.getByRole('heading', { name: 'ことばブリッジ' })).toBeVisible()

  // Shown once: a reload goes straight home.
  await page.reload()
  await expect(page.getByRole('heading', { name: 'ことばブリッジ' })).toBeVisible()

  // Reopened from settings.
  await page.getByTestId('settings').click()
  await page.getByTestId('settings-welcome').click()
  await expect(page.getByTestId('welcome-page-1')).toBeVisible()
  await page.getByTestId('welcome-skip').click()
  await expect(page.getByTestId('due-count')).toBeVisible()
})

test('welcome tour: skip marks it seen', async ({ page }) => {
  await page.goto('./')
  await page.getByTestId('welcome-skip').click()
  await page.reload()
  await expect(page.getByTestId('due-count')).toBeVisible()
})

test('tap targets are at least 44 px on the main screens', async ({ page }) => {
  await page.goto('./?demo=1')
  for (const route of ['', '#/learn', '#/words', '#/word/L05-W01', '#/settings', '#/review']) {
    await page.goto(`./${route}`)
    await expect(page.locator('main')).toBeVisible()
    const small = await page.evaluate(() =>
      [...document.querySelectorAll('button, select, input:not([hidden]), [role=button]')]
        .map((el) => ({ el, b: el.getBoundingClientRect() }))
        .filter(({ el, b }) => b.width > 0 && (b.width < 43.5 || b.height < 43.5) && !el.closest('label'))
        .map(({ el, b }) => `${el.className || el.tagName} ${Math.round(b.width)}x${Math.round(b.height)}`),
    )
    expect(small, `route "${route}"`).toEqual([])
  }
})

test('そら先生 speaks after an answer', async ({ page }) => {
  await page.goto('./?demo=1')
  await page.getByTestId('home-review').click()
  await page.getByTestId(`option-${await correctId(page)}`).click()
  await expect(page.getByTestId('sora-says')).toBeVisible()
  await shot(page, '8-feedback-sora')
})

/** Drags with real pointer moves, in small steps, like a finger. */
async function drag(page: Page, from: { x: number; y: number }, to: { x: number; y: number }, steps = 12) {
  await page.mouse.move(from.x, from.y)
  await page.mouse.down()
  await page.mouse.move(to.x, to.y, { steps })
  await page.mouse.up()
}
/** Waits until the screen has finished sliding in. */
const settled = (page: Page) =>
  expect.poll(() => page.locator('main').evaluate((m) => getComputedStyle(m).transform)).toBe('none')
/** Waits until an element stops moving. */
async function stable(page: Page, testId: string) {
  let last = ''
  await expect.poll(async () => {
    const b = JSON.stringify(await page.getByTestId(testId).boundingBox())
    const same = b === last
    last = b
    return same
  }, { intervals: [100] }).toBe(true)
}
const center = async (page: Page, testId: string) => {
  const b = (await page.getByTestId(testId).boundingBox())!
  return { x: b.x + b.width / 2, y: b.y + b.height / 2 }
}

test('matching: drag a card onto its partner to pair it, a wrong drop springs back', async ({ page }) => {
  await page.goto('./#/learn')
  for (let i = 0; i < 5; i++) await page.getByTestId('learn-next').click()
  await expect(page.getByTestId('matching-title')).toBeVisible()
  await stable(page, 'tile-chinese-L05-W01')
  // Wrong partner: not matched, card returns home.
  const home = await center(page, 'tile-chinese-L05-W01')
  await drag(page, home, await center(page, 'tile-japanese-L05-W02'))
  await expect(page.getByTestId('tile-chinese-L05-W01')).not.toHaveClass(/matched/)
  await expect.poll(async () => (await center(page, 'tile-chinese-L05-W01')).x).toBeCloseTo(home.x, -1)
  // Right partner: matched.
  await drag(page, await center(page, 'tile-chinese-L05-W01'), await center(page, 'tile-japanese-L05-W01'))
  await expect(page.getByTestId('tile-chinese-L05-W01')).toHaveClass(/matched/)
  await expect(page.getByTestId('tile-japanese-L05-W01')).toHaveClass(/matched/)
})

test('welcome tour: swipe to turn pages, rubber-band on the first page', async ({ page }) => {
  await page.goto('./')
  await expect(page.getByTestId('welcome-page-1')).toBeVisible()
  const card = await center(page, 'welcome-page-1')
  // Swiping right on the first page has nowhere to go.
  await drag(page, card, { x: card.x + 150, y: card.y })
  await expect(page.getByTestId('welcome-page-1')).toBeVisible()
  // A swipe to the left turns to page 2, and back again to the right.
  await drag(page, card, { x: card.x - 250, y: card.y })
  await expect(page.getByTestId('welcome-page-2')).toBeVisible()
  await drag(page, await center(page, 'welcome-page-2'), { x: card.x + 250, y: card.y })
  await expect(page.getByTestId('welcome-page-1')).toBeVisible()
})

test('learn: swipe the card left for the next word', async ({ page }) => {
  await page.goto('./#/learn')
  await expect(page.locator('.nav-title')).toHaveText('覚える 1/5')
  const c = await center(page, 'pair-card')
  await drag(page, c, { x: c.x - 260, y: c.y + 4 })
  await expect(page.locator('.nav-title')).toHaveText('覚える 2/5')
  await expect(page.locator('.progress')).toBeVisible()
})

test('settings: iOS controls (segmented, stepper, switches, voice list)', async ({ page }) => {
  await page.goto('./#/settings')
  await expect(page.getByTestId('script-simplified')).toHaveAttribute('aria-checked', 'true')
  await page.getByRole('button', { name: '1日の新しい単語を増やす' }).click()
  await expect(page.getByTestId('daily-limit')).toHaveText('6語')
  const sounds = page.getByTestId('sounds')
  await expect(sounds).toHaveAttribute('aria-checked', 'true')
  await sounds.click()
  await expect(sounds).toHaveAttribute('aria-checked', 'false')
  await page.reload()
  await expect(page.getByTestId('sounds')).toHaveAttribute('aria-checked', 'false')
  await expect(page.getByTestId('daily-limit')).toHaveText('6語')
  await page.getByTestId('voice-row').click()
  await expect(page.getByRole('radiogroup', { name: '声' })).toBeVisible()
  await expect(page.getByRole('radio', { name: /自動/ })).toHaveAttribute('aria-checked', 'true')
  await shot(page, '9-settings-voice')
  await page.getByTestId('close').click()
  await expect(page.locator('.nav-title')).toHaveText('設定')
})

test('every screen has a way out and the gear in the same place', async ({ page }) => {
  await page.goto('./?demo=1')
  await expect(page.getByTestId('due-count')).toHaveText('4')
  const gearAt = async () => {
    await expect(page.getByTestId('settings')).toBeVisible()
    await settled(page)
    await stable(page, 'settings')
    return (await page.getByTestId('settings').boundingBox())!
  }
  const g0 = await gearAt()
  for (const route of ['#/learn', '#/review', '#/words', '#/word/L05-W01']) {
    await page.goto(`./${route}`)
    await expect(page.getByTestId('close')).toBeVisible()
    const g = await gearAt()
    expect(Math.abs(g.x - g0.x) + Math.abs(g.y - g0.y), route).toBeLessThan(2)
    expect(g.width).toBeGreaterThanOrEqual(44)
  }
})

test.describe('reduced motion', () => {
  test.use({ reducedMotion: 'reduce' })
  test('screens switch without sliding and buttons do not scale', async ({ page }) => {
    await page.goto('./')
    await page.getByTestId('home-words').click()
    // No transform left on the new screen: it cross-fades instead of sliding.
    await expect.poll(() => page.locator('main').evaluate((m) => getComputedStyle(m).transform)).toBe('none')
    const dur = await page.locator('.word-row').first().evaluate((b) => getComputedStyle(b).transitionDuration)
    expect(parseFloat(dur)).toBeLessThan(0.01)
  })
})
