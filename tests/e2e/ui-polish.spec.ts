import { expect, test, type Page } from '@playwright/test'

// UI polish: そら先生's card, the paw on the progress bar, review rounds,
// no page zoom, controls that never select their labels.

test.use({ serviceWorkers: 'block' })

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('kotoba-bridge:onboarded', '1')
    localStorage.setItem('kb-release-seen', '9999.12.31')
    const w = window as unknown as { __played: string[] }
    w.__played = []
    HTMLMediaElement.prototype.play = function () {
      w.__played.push(this.src)
      return Promise.resolve()
    }
  })
  await page.route('**/audio/zh/**', (r) => r.abort())
})

const played = (page: Page) => page.evaluate(() => (window as unknown as { __played: string[] }).__played.slice())

test('そら先生: tap → he hops, talks in his voice, and the card says English is coming', async ({ page }) => {
  await page.goto('./?demo=1#/')
  const avatar = page.getByTestId('sora-avatar')
  await expect(avatar).toHaveAttribute('aria-label', 'そら先生')
  const box = (await avatar.boundingBox())!
  expect(box.width).toBeGreaterThanOrEqual(44)
  expect(box.height).toBeGreaterThanOrEqual(44)

  await avatar.click()
  const dialog = page.getByTestId('sora-dialog')
  await expect(dialog).toBeVisible()
  await expect(dialog).toContainText('英語の じゅぎょうを じゅんびちゅう')
  await expect(dialog).toContainText('ほかの ことば')
  await expect(page.getByTestId('sora-line')).toHaveText('にゃ！ そらだよ。')
  await expect.poll(async () => (await played(page)).at(-1)).toMatch(/audio\/sora\/greet-1\.mp3$/)
  await page.waitForTimeout(500)
  await page.screenshot({ path: 'docs/screens/39-sora-dialog.png' })

  // Tapping him again: another line, a pose that fits it, another clip.
  await page.waitForTimeout(400)
  await page.getByTestId('sora-talk').click()
  await expect(page.getByTestId('sora-line')).not.toHaveText('にゃ！ そらだよ。')
  const line = await dialog.getAttribute('data-line')
  await expect.poll(async () => (await played(page)).at(-1)).toMatch(new RegExp(`audio/sora/${line}\\.mp3$`))
  // A second tap right away is ignored (no stacking).
  await page.waitForTimeout(700)
  const n = (await played(page)).length
  await page.getByTestId('sora-talk').evaluate((b: HTMLElement) => {
    b.click()
    b.click()
    b.click()
  })
  expect((await played(page)).length).toBe(n + 1)

  // The clip exists.
  const res = await page.request.get(`audio/sora/${line}.mp3`)
  expect(res.ok()).toBe(true)

  await page.getByTestId('sora-dialog-close').click()
  await expect(dialog).toHaveCount(0)
  await expect(avatar).toBeFocused()

  // Escape closes too; the backdrop too.
  await avatar.click()
  await expect(dialog).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(dialog).toHaveCount(0)
})

test('そら先生 with reduced motion and sounds off: a quiet cross-fade', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('./?demo=1#/settings')
  await page.getByRole('switch', { name: '正解・不正解の音' }).click()
  await page.evaluate(() => (location.hash = '#/'))
  await page.getByTestId('sora-avatar').click()
  await expect(page.getByTestId('sora-dialog')).toBeVisible()
  await expect(page.getByTestId('sora-line')).not.toBeEmpty()
  expect((await played(page)).filter((s) => s.includes('/audio/sora/'))).toEqual([])
  expect(await page.locator('.sora-pic').evaluate((el) => getComputedStyle(el).animationName)).toBe('none')
})

test('the paw sits on the bar: centred on its line and on the end of the fill', async ({ page }) => {
  for (const width of [320, 375, 393, 430]) {
    await page.setViewportSize({ width, height: 800 })
    await page.goto('./?demo=many#/review')
    const bar = page.locator('.navbar .progress')
    await expect(bar).toBeVisible()
    for (const p of [0, 0.1, 0.5, 1]) {
      const m = await bar.evaluate(async (el, p) => {
        el.style.setProperty('--p', String(p))
        const fill = el.querySelector<HTMLElement>('.progress-fill')!
        fill.style.transform = `scaleX(${p})`
        fill.style.transition = el.querySelector<HTMLElement>('.progress-paw')!.style.transition = 'none'
        await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))
        const t = el.querySelector('.progress-track')!.getBoundingClientRect()
        const f = fill.getBoundingClientRect()
        const paw = el.querySelector('.progress-paw')!.getBoundingClientRect()
        return { trackMid: t.top + t.height / 2, pawMid: paw.top + paw.height / 2, fillEnd: p === 0 ? t.left : f.right, pawX: paw.left + paw.width / 2, pawLeft: paw.left, pawRight: paw.right, barLeft: el.getBoundingClientRect().left, barRight: el.getBoundingClientRect().right }
      }, p)
      expect(Math.abs(m.pawMid - m.trackMid), `${width} ${p} vertical`).toBeLessThan(1)
      expect(Math.abs(m.pawX - m.fillEnd), `${width} ${p} horizontal`).toBeLessThan(1)
      expect(m.pawLeft).toBeGreaterThanOrEqual(m.barLeft - 0.5)
      expect(m.pawRight).toBeLessThanOrEqual(m.barRight + 0.5)
    }
  }
})

test('300 cards due: one round of 20, then つづける or 今日はここまで', async ({ page }) => {
  test.setTimeout(120_000)
  await page.goto('./?demo=many#/review')
  await expect(page.getByRole('heading', { name: '復習 1/20' })).toBeVisible()
  await expect(page.getByTestId('review-later')).toHaveText('このあと 280枚')
  await page.waitForTimeout(400)
  await page.screenshot({ path: 'docs/screens/40-review-round.png' })
  for (let i = 0; i < 20; i++) {
    const id = await page.locator('.choice:not([data-answered])').getAttribute('data-answer')
    await page.getByTestId(`option-${id}`).click()
    await page.getByTestId('next').click()
  }
  await expect(page.getByTestId('review-left')).toHaveText('今日の復習は あと280枚。')
  await expect(page.getByTestId('review-continue')).toHaveText('つづける（20枚）')
  await page.screenshot({ path: 'docs/screens/41-review-round-end.png' })
  await page.getByTestId('review-continue').click()
  await expect(page.getByRole('heading', { name: '復習 1/20' })).toBeVisible()
  await expect(page.getByTestId('review-later')).toHaveText('このあと 260枚')
  // No horizontal overflow, even at a small width with large text.
  await page.setViewportSize({ width: 320, height: 700 })
  await page.addStyleTag({ content: 'html { font-size: 130% !important; }' })
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0)
})

test('Settings: 1回の復習 10 / 20 / 30', async ({ page }) => {
  await page.goto('./?demo=many#/settings')
  await page.getByTestId('review-round-10').click()
  await page.evaluate(() => (location.hash = '#/review'))
  await expect(page.getByRole('heading', { name: '復習 1/10' })).toBeVisible()
})

test('native-app behaviour: no page zoom, controls never select their labels, content does', async ({ page }) => {
  await page.goto('./?demo=1#/word/L05-W01')
  const viewport = await page.locator('meta[name="viewport"]').getAttribute('content')
  expect(viewport).toContain('maximum-scale=1')
  expect(viewport).toContain('user-scalable=no')
  expect(await page.evaluate(() => getComputedStyle(document.documentElement).touchAction)).toBe('manipulation')
  // Safari's pinch gesture is cancelled.
  expect(
    await page.evaluate(() => {
      const e = new Event('gesturestart', { cancelable: true })
      document.dispatchEvent(e)
      return e.defaultPrevented
    }),
  ).toBe(true)
  const sel = (loc: string) => page.locator(loc).first().evaluate((el) => getComputedStyle(el).webkitUserSelect || getComputedStyle(el).userSelect)
  expect(await sel('button.btn, button.icon-btn')).toBe('none')
  expect(await sel('.navbar')).toBe('none')
  expect(await sel('.slip-ja')).not.toBe('none')
})

test('7 new words: the pair game comes in boards of at most 5', async ({ page }) => {
  await page.goto('./?demo=1#/settings')
  for (let i = 0; i < 2; i++) await page.getByRole('button', { name: '1日の新しい単語を増やす' }).click()
  await page.evaluate(() => (location.hash = '#/learn'))
  for (let i = 0; i < 7; i++) await page.getByTestId('learn-next').click()
  await expect(page.getByTestId('matching-title')).toContainText('1/2')
  expect(await page.locator('.board .col').first().locator('.tile').count()).toBeLessThanOrEqual(5)
})
