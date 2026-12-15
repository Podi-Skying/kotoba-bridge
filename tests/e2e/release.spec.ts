import { expect, test } from '@playwright/test'
import { RELEASE } from '../../src/data/release'

// 「新しくなったよ」: one note after an update, on the home screen only.

test('an existing learner sees the latest note once; OK dismisses it for good', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('kotoba-bridge:onboarded', '1')
    if (!sessionStorage.getItem('seeded')) {
      sessionStorage.setItem('seeded', '1')
      localStorage.setItem('kb-release-seen', '2026.11.01') // an older note was seen; a later one was missed
    }
  })
  await page.goto('./?demo=1#/')
  const note = page.getByTestId('release-note')
  await expect(note).toBeVisible()
  await expect(note).toContainText('新しくなったよ')
  await expect(note.locator('li')).toHaveCount(RELEASE.bullets.length)
  await expect(page.locator('.release-title')).toBeFocused()
  await page.waitForTimeout(600)
  await page.screenshot({ path: 'docs/screens/29-release-note.png' })
  await page.getByTestId('release-ok').click()
  await expect(note).toHaveCount(0)
  const seen = await page.evaluate(() => localStorage.getItem('kb-release-seen'))
  expect(seen).toMatch(/^\d{4}\.\d{2}\.\d{2}/)
  expect(seen).not.toBe('2026.11.01')
  await page.reload()
  await expect(page.getByTestId('home-review')).toBeVisible()
  await page.waitForTimeout(1000)
  await expect(note).toHaveCount(0)

  // Settings can open it again.
  await page.goto('./?demo=1#/settings')
  await page.getByTestId('settings-release').click()
  await expect(note).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(note).toHaveCount(0)
})

test('a new install never sees it', async ({ page }) => {
  await page.goto('./#/')
  // First-run tour: nothing.
  await page.waitForTimeout(1200)
  await expect(page.getByTestId('release-note')).toHaveCount(0)
})

test('not shown when opening straight into a review', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('kotoba-bridge:onboarded', '1'))
  await page.goto('./?demo=1#/review')
  await page.waitForTimeout(1200)
  await expect(page.getByTestId('release-note')).toHaveCount(0)
})
