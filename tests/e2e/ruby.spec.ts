import { expect, test, type Page } from '@playwright/test'

// Each hanzi has its own pinyin syllable centred above it, and no two
// columns overlap. Runs on iPhone 15 WebKit like the other e2e tests.

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => { localStorage.setItem('kotoba-bridge:onboarded', '1'); localStorage.setItem('kb-release-seen', '9999.12.31') })
})

interface Report {
  columns: number
  offCentre: string[]
  overlaps: string[]
}

/** Measures every visible ruby column on the page. */
async function measure(page: Page): Promise<Report> {
  await page.evaluate(() => document.fonts.ready)
  return page.evaluate(() => {
    const out = { columns: 0, offCentre: [] as string[], overlaps: [] as string[] }
    for (const ruby of document.querySelectorAll<HTMLElement>('.ruby')) {
      if (!ruby.offsetParent) continue
      const cols = [...ruby.querySelectorAll<HTMLElement>(':scope > .rg > .rc')]
      const boxes = cols.map((c) => {
        const p = c.querySelector('.rp')!.getBoundingClientRect()
        const h = c.querySelector('.rh')!.getBoundingClientRect()
        return { text: `${c.querySelector('.rh')!.textContent}${c.querySelector('.rp')!.textContent}`, p, h, punct: c.classList.contains('punct') }
      })
      boxes.forEach((b, i) => {
        out.columns++
        const dx = Math.abs(b.p.left + b.p.width / 2 - (b.h.left + b.h.width / 2))
        if (!b.punct && dx > 2) out.offCentre.push(`${b.text} off by ${dx.toFixed(1)}px`)
        const next = boxes[i + 1]
        if (!next || next.punct) return
        const sameLine = Math.abs(next.h.top - b.h.top) < 2
        if (!sameLine) return
        const right = Math.max(b.p.right, b.h.right)
        const left = Math.min(next.p.left, next.h.left)
        if (right > left + 0.5) out.overlaps.push(`${b.text} / ${next.text}: ${(right - left).toFixed(1)}px`)
      })
    }
    return out
  })
}

async function check(page: Page, minColumns: number) {
  const r = await measure(page)
  expect(r.offCentre).toEqual([])
  expect(r.overlaps).toEqual([])
  expect(r.columns).toBeGreaterThanOrEqual(minColumns)
}

for (const script of ['simplified', 'traditional'] as const) {
  test(`pinyin sits over its own character (${script})`, async ({ page }) => {
    await page.goto('./#/settings')
    await page.getByTestId(`script-${script}`).click()

    // Word detail: pair card + example sentence.
    for (const id of ['L05-W01', 'L05-W12', 'L05-W16', 'L05-W24', 'L05-W27']) {
      await page.goto(`./#/word/${id}`)
      await expect(page.locator('.slip .ruby')).toBeVisible()
      await check(page, 6)
    }
    if (script === 'simplified') await page.screenshot({ path: 'docs/screens/15-pinyin-word.png' })

    // Word list with the grammar patterns and their example sentences.
    await page.goto('./#/words')
    await page.locator('.pattern').first().scrollIntoViewIfNeeded()
    await check(page, 100)
    if (script === 'simplified') {
      await page.locator('.pattern').first().scrollIntoViewIfNeeded()
      await page.screenshot({ path: 'docs/screens/16-pinyin-grammar.png' })
    }

    // Learning: the pair card, then the matching tiles.
    await page.goto('./#/learn')
    await check(page, 2)
  })
}

test('pinyin on Chinese options stays hidden until the answer', async ({ page }) => {
  await page.goto('./?demo=1#/review')
  // Only the question on screen: the one before may still be leaving.
  const open = page.locator('.choice:not([data-answered])')
  const options = open.locator('[data-testid^="option-"] .ruby')
  // Answer questions until one asks for the Chinese (日本語 → 中国語).
  for (let i = 0; i < 12; i++) {
    await expect(open.locator('[data-testid^="option-"]').first()).toBeVisible()
    if ((await options.count()) > 0) break
    await open.locator('[data-testid^="option-"]').first().click()
    await page.getByTestId('next').click()
  }
  expect(await options.count()).toBeGreaterThan(0)
  await open.evaluate((el) => el.setAttribute('data-test-q', '1'))
  const asked = page.locator('.choice[data-test-q]')
  await expect(asked.locator('[data-testid^="option-"] .ruby .rp').first()).toBeHidden()
  await asked.locator('[data-testid^="option-"]').first().click()
  await expect(asked.locator('[data-testid^="option-"] .ruby .rp').first()).toBeVisible()
  await check(page, 2)
})

test('every word fits on one line inside its card', async ({ page }) => {
  await page.goto('./#/words')
  await page.evaluate(() => document.fonts.ready)
  const bad = await page.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>('.face .ruby')].flatMap((el) => {
      const paper = el.closest('.paper')!.getBoundingClientRect()
      const b = el.getBoundingClientRect()
      const tops = new Set([...el.querySelectorAll('.rh')].map((r) => Math.round(r.getBoundingClientRect().top)))
      return b.left < paper.left || b.right > paper.right || tops.size > 1 ? [el.textContent] : []
    }),
  )
  expect(bad).toEqual([])
})
