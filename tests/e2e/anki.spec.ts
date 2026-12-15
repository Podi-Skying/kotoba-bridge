import { expect, test, type Page } from '@playwright/test'

// Anki-style features and そら's reminders on iPhone 15 WebKit.

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('kotoba-bridge:onboarded', '1'); localStorage.setItem('kb-release-seen', '9999.12.31')
    if ('speechSynthesis' in window) speechSynthesis.speak = () => {}
  })
  await page.route('**/audio/**/*.mp3', (r) => r.abort())
})

const db = (page: Page) =>
  page.evaluate(
    () =>
      new Promise<{ cards: { id: string; dueDay: string; box: number; suspended?: boolean; lastAnsweredDay?: string }[]; logs: { cardId: string }[] }>((resolve) => {
        const req = indexedDB.open('kotoba-bridge')
        req.onsuccess = () => {
          const tx = req.result.transaction(['cards', 'logs'], 'readonly')
          const cards = tx.objectStore('cards').getAll()
          const logs = tx.objectStore('logs').getAll()
          tx.oncomplete = () => resolve({ cards: cards.result, logs: logs.result })
        }
      }),
  )

test('home: そら reminder about her words; 学習の記録 shows today, streak, forecast, calendar', async ({ page }) => {
  await page.goto('./?demo=1#/')
  const banner = page.getByTestId('reminder')
  await expect(banner).toBeVisible()
  const text = (await banner.textContent()) ?? ''
  expect(text).toContain('そら先生より')
  expect(text.length).toBeGreaterThan(15)
  await page.waitForTimeout(400)
  await page.screenshot({ path: 'docs/screens/20-home-reminder.png' })

  // The next visit shows a different message.
  const first = await banner.getAttribute('data-id')
  await page.reload()
  await expect(page.getByTestId('reminder')).not.toHaveAttribute('data-id', first!)

  await page.getByTestId('home-stats').click()
  await expect(page.getByTestId('stat-due')).toHaveText('4')
  await expect(page.getByTestId('stat-answered')).toHaveText('0')
  await expect(page.getByTestId('stat-streak')).toHaveText('0日')
  await expect(page.getByTestId('stat-retention')).toHaveText('—')
  await expect(page.getByTestId('forecast').locator('.bar-col')).toHaveCount(7)
  await expect(page.getByTestId('forecast').locator('.bar-n').first()).toHaveText('4')
  await expect(page.getByTestId('heatmap').locator('.heat-cell')).toHaveCount(84)
  await page.waitForTimeout(400)
  await page.screenshot({ path: 'docs/screens/21-stats.png', fullPage: true })
})

test('review: a mis-tap can be taken back; the card keeps its box and returns tomorrow', async ({ page }) => {
  await page.goto('./?demo=1#/review')
  const answer = await page.locator('.choice').getAttribute('data-answer')
  const wrong = page.locator(`.option:not([data-id="${answer}"])`).first()
  await wrong.click()
  await expect(page.getByTestId('undo')).toBeVisible()
  await page.screenshot({ path: 'docs/screens/22-undo.png' })
  const before = await db(page)
  await page.getByTestId('undo').click()
  await expect(page.locator('.choice')).toBeVisible()
  const after = await db(page)
  expect(after.logs.length).toBe(before.logs.length) // nothing logged
  const changed = after.cards.filter((c) => JSON.stringify(c) !== JSON.stringify(before.cards.find((b) => b.id === c.id)))
  expect(changed).toHaveLength(1)
  const was = before.cards.find((b) => b.id === changed[0].id)!
  expect(changed[0].box).toBe(was.box)
  expect(changed[0].dueDay > was.dueDay).toBe(true)
  // Finish the round: 3 left, all right.
  for (let i = 0; i < 3; i++) {
    const q = page.locator('.choice:not([data-answered])')
    const a = await q.getAttribute('data-answer')
    await q.locator(`.option[data-id="${a}"]`).click()
    await page.getByTestId('next').click()
  }
  await expect(page.getByText('取り消した1枚は ボックスそのままで、明日もう一度出てきます。')).toBeVisible()
})

test('word list: search and filters; card info and お休み leave a card out of reviews', async ({ page }) => {
  await page.goto('./?demo=1#/words')
  await page.getByTestId('search').fill('guo')
  await expect(page.locator('.word-row')).not.toHaveCount(30)
  const n = await page.locator('.word-row').count()
  expect(n).toBeGreaterThan(0)
  for (const label of await page.locator('.word-row').evaluateAll((els) => els.map((e) => e.getAttribute('aria-label')))) expect(label).toMatch(/国|國/)
  await page.getByTestId('search').fill('')
  await page.getByTestId('filter-due').click()
  await expect(page.locator('.word-row')).toHaveCount(2)
  await expect(page.locator('.word-tag.due')).toHaveCount(2)
  await page.waitForTimeout(300)
  await page.screenshot({ path: 'docs/screens/23-words-filter.png' })
  await page.getByTestId('filter-new').click()
  await expect(page.locator('.word-row')).toHaveCount(24)
  await page.getByTestId('filter-all').click()

  await page.locator('.word-row').first().click()
  // 記録 is folded by default: the page is about the word.
  await expect(page.getByTestId('record-summary')).toHaveText('次の復習：今日')
  await expect(page.getByTestId('info-zhToJa')).toBeHidden()
  await page.getByTestId('record-toggle').click()
  await expect(page.getByTestId('record-toggle')).toHaveAttribute('aria-expanded', 'true')
  await expect(page.getByTestId('next-zhToJa')).toHaveText('次の復習：今日')
  await expect(page.getByTestId('info-zhToJa')).toContainText('正答率')
  // No system terms by default: the box number sits inside くわしく.
  await expect(page.getByTestId('info-zhToJa').getByText('ボックス 1')).toBeHidden()
  await page.getByTestId('info-zhToJa').getByText('くわしく').click()
  await expect(page.getByTestId('info-zhToJa').getByText('ボックス 1')).toBeVisible()
  await page.getByTestId('rest-zhToJa').click()
  await expect(page.getByTestId('next-zhToJa')).toHaveText('お休み中（復習に出ません）')
  await page.getByTestId('rest-zhToJa').scrollIntoViewIfNeeded()
  await page.waitForTimeout(300)
  await page.screenshot({ path: 'docs/screens/24-card-info.png' })
  expect((await db(page)).cards.find((c) => c.id === 'L05-W01|zhToJa')?.suspended).toBe(true)

  await page.evaluate(() => (location.hash = '#/'))
  await expect(page.getByTestId('due-count')).toHaveText('3')
  await page.evaluate(() => (location.hash = '#/words'))
  await page.getByTestId('filter-rest').click()
  await expect(page.locator('.word-row')).toHaveCount(1)
  await page.locator('.word-row').first().click()
  await page.getByTestId('record-toggle').click()
  await page.getByTestId('rest-zhToJa').click()
  // Saved (the line changes after the write), then home.
  await expect(page.getByTestId('next-zhToJa')).toHaveText('次の復習：今日')
  await page.evaluate(() => (location.hash = '#/'))
  await expect(page.getByTestId('due-count')).toHaveText('4')
})

test('settings: リマインダー has no message preview (random, not chosen), time picks the calendar file, banner can be turned off', async ({ page, request, baseURL }) => {
  await page.goto('./?demo=1#/settings')
  await expect(page.getByTestId('reminder-on')).toBeVisible()
  // Kai: the message is random and not selectable, so it is not shown here.
  await expect(page.getByTestId('reminder-preview')).toHaveCount(0)
  await expect(page.getByTestId('reminder-next')).toHaveCount(0)
  await expect(page.getByText('ほかの例')).toHaveCount(0)
  await expect(page.getByText('そら先生のメッセージ（例）')).toHaveCount(0)
  await expect(page.getByTestId('calendar')).toHaveAttribute('href', /calendar\/reminder-1900\.ics$/)
  await page.getByTestId('reminder-time').selectOption('07:30')
  await expect(page.getByTestId('calendar')).toHaveAttribute('href', /calendar\/reminder-0730\.ics$/)
  await page.getByTestId('reminder-time').scrollIntoViewIfNeeded()
  await page.waitForTimeout(300)
  await page.screenshot({ path: 'docs/screens/25-settings-reminder.png' })

  const href = (await page.getByTestId('calendar').getAttribute('href'))!
  const res = await request.get(new URL(href, baseURL).toString())
  expect(res.ok()).toBe(true)
  const body = await res.text()
  expect(body).toContain('DTSTART:20261215T073000')
  expect(body).toContain('BEGIN:VALARM')

  // In Safari (not the Home Screen app) iPhone cannot get push: the settings say how.
  await expect(page.getByTestId('push-note')).toContainText('ホーム画面に追加')
  await expect(page.getByTestId('push-on')).toHaveCount(0)

  await page.getByTestId('reminder-on').click()
  await page.reload()
  await expect(page.getByTestId('reminder-time')).toHaveValue('07:30')
  await page.evaluate(() => (location.hash = '#/'))
  await expect(page.getByTestId('due-count')).toBeVisible()
  await expect(page.getByTestId('reminder')).toHaveCount(0)
})
