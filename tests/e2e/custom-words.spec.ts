import { expect, test, type Page } from '@playwright/test'

// 自分のカード: add (auto pinyin and 繁體字), study, edit, delete with undo;
// hide a textbook card and bring it back.

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('kotoba-bridge:onboarded', '1')
    localStorage.setItem('kb-release-seen', '9999.12.31')
  })
  await page.route('**/audio/**/*.mp3', (r) => r.abort())
})

const userWords = (page: Page) =>
  page.evaluate(
    () =>
      new Promise<{ kind: string; id: string; deleted?: boolean; learnFirst?: boolean; word?: { simplified: string; traditional: string; py: string[]; ja: string } }[]>((resolve) => {
        const req = indexedDB.open('kotoba-bridge')
        req.onsuccess = () => {
          const g = req.result.transaction('words').objectStore('words').getAll()
          g.onsuccess = () => resolve(g.result)
        }
      }),
  )

async function addCoffee(page: Page, learnFirst = true) {
  await page.goto('./#/words')
  await page.getByTestId('add-word').click()
  await expect(page.getByTestId('word-form')).toBeVisible()
  await page.getByTestId('wf-simplified').fill('喝咖啡')
  // Filled in by itself, from the simplified form.
  await expect(page.getByTestId('wf-pinyin')).toHaveValue('hē kā fēi', { timeout: 15_000 })
  await expect(page.getByTestId('wf-traditional')).toHaveValue('喝咖啡')
  await page.getByTestId('wf-ja').fill('コーヒーを飲む')
  await expect(page.getByTestId('wf-preview').locator('.pair')).toBeVisible()
  await page.getByTestId('wf-example-toggle').click()
  await page.getByTestId('wf-exampleSimplified').fill('我们去喝咖啡吧。')
  await expect(page.getByTestId('wf-examplePinyin')).toHaveValue('wǒ men qù hē kā fēi ba')
  await page.getByTestId('wf-exampleJa').fill('コーヒーを飲みに行こう。')
  if (learnFirst) await page.getByTestId('wf-learn-first').click()
}

test('add a card: auto pinyin and 繁體字, then it is studied first', async ({ page }) => {
  await addCoffee(page)
  await page.waitForTimeout(300)
  await page.screenshot({ path: 'docs/screens/34-add-word.png' })
  await page.getByTestId('wf-save').click()
  await expect(page.getByTestId('word-form')).toHaveCount(0)
  // Its own page, with the device-voice note.
  await expect(page).toHaveURL(/#\/word\/custom-/)
  await expect(page.getByTestId('custom-note')).toBeVisible()
  await expect(page.locator('.pair .hanzi').first()).toHaveText(/喝咖啡/)
  await page.waitForTimeout(300)
  await page.screenshot({ path: 'docs/screens/35-own-word.png' })
  const [rec] = await userWords(page)
  expect(rec).toMatchObject({ kind: 'custom', learnFirst: true, word: { simplified: '喝咖啡', traditional: '喝咖啡', py: ['hē', 'kā', 'fēi'], ja: 'コーヒーを飲む' } })

  // In the list, under 自分のカード.
  await page.goto('./#/words')
  await page.getByTestId('filter-mine').click()
  await expect(page.locator('.word-row')).toHaveCount(1)
  await expect(page.locator('.word-tag.mine')).toHaveCount(1)
  await page.getByTestId('filter-all').click()
  await expect(page.locator('h2.section-title').first()).toHaveText('単語（31語）')

  // 今日から学ぶ: the first new word.
  await page.goto('./#/learn')
  await expect(page.getByRole('heading', { name: /覚える/ })).toBeVisible()
  await expect(page.getByTestId('pair-card').locator('.hanzi')).toHaveText(/喝咖啡/)
})

test('a duplicate gets a warning; a wrong pinyin count is refused', async ({ page }) => {
  await page.goto('./#/words')
  await page.getByTestId('add-word').click()
  await page.getByTestId('wf-simplified').fill('哪国人')
  await expect(page.getByTestId('wf-duplicate')).toContainText('もうあります')
  await expect(page.getByTestId('wf-traditional')).toHaveValue('哪國人', { timeout: 15_000 })
  await page.getByTestId('wf-pinyin').fill('na3 guo2')
  await page.getByTestId('wf-ja').fill('どこの国の人')
  await page.getByTestId('wf-save').click()
  await expect(page.getByTestId('wf-pinyin-err')).toContainText('3つ')
  await expect(page.getByTestId('word-form')).toBeVisible()
  await page.getByTestId('wf-pinyin').fill('na3 guo2 ren2')
  await expect(page.getByTestId('wf-syllables')).toContainText('nǎ guó rén')
  await page.getByTestId('wf-save').click()
  await expect(page).toHaveURL(/#\/word\/custom-/)
})

test('edit keeps the card; delete asks, then 元に戻す brings it back', async ({ page }) => {
  await addCoffee(page, false)
  await page.getByTestId('wf-save').click()
  await expect(page).toHaveURL(/#\/word\/custom-/)
  const url = page.url()

  await page.getByTestId('edit-word').click()
  await expect(page.getByTestId('wf-pinyin')).toHaveValue('hē kā fēi')
  await page.getByTestId('wf-ja').fill('コーヒーを飲む（カフェで）')
  await page.getByTestId('wf-save').click()
  await expect(page.getByTestId('word-form')).toHaveCount(0)
  await expect(page.locator('#app .pair')).toContainText('カフェで')
  expect(page.url()).toBe(url)

  await page.getByTestId('delete-word').click()
  await expect(page.getByTestId('delete-sheet')).toContainText('学習の記録・録音')
  await page.waitForTimeout(300)
  await page.screenshot({ path: 'docs/screens/36-delete-word.png' })
  await page.getByTestId('delete-confirm').click()
  await expect(page).toHaveURL(/#\/words$/)
  await expect(page.getByTestId('toast')).toContainText('削除しました')
  await page.getByTestId('filter-mine').click()
  await expect(page.locator('.word-row')).toHaveCount(0)
  await page.getByTestId('toast-action').click()
  await expect(page).toHaveURL(url)
  await expect(page.getByTestId('custom-note')).toBeVisible()

  // Deleted for good: a tombstone stays for the other devices.
  await page.getByTestId('delete-word').click()
  await page.getByTestId('delete-confirm').click()
  await page.waitForTimeout(5500)
  const recs = await userWords(page)
  expect(recs).toHaveLength(1)
  expect(recs[0]).toMatchObject({ deleted: true })
  expect(recs[0].word).toBeUndefined()
  await page.goto(url)
  await expect(page.locator('main')).toBeVisible()
})

test('a textbook card can be hidden (not deleted) and shown again', async ({ page }) => {
  await page.goto('./?demo=1#/word/L05-W01')
  await expect(page.getByTestId('delete-word')).toHaveCount(0)
  await page.getByTestId('hide-word').click()
  await expect(page.getByTestId('hidden-note')).toBeVisible()
  await expect(page.getByTestId('toast')).toContainText('非表示')
  await page.goto('./?demo=1#/words')
  await expect(page.locator('h2.section-title').first()).toHaveText('単語（29語）')
  await page.getByTestId('filter-hidden').click()
  await expect(page.locator('.word-row')).toHaveCount(1)
  // Its due cards leave the reviews (the demo has 4 due: 2 words × 2).
  await page.goto('./?demo=1#/')
  await expect(page.getByTestId('due-count')).toHaveText('2')
  await page.goto('./?demo=1#/word/L05-W01')
  await page.getByTestId('unhide-word').click()
  await expect(page.getByTestId('hide-word')).toBeVisible()
  await page.goto('./?demo=1#/')
  await expect(page.getByTestId('due-count')).toHaveText('4')
})
