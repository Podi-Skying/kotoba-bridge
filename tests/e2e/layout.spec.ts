import { expect, test, type Page } from '@playwright/test'

// 破圖 sweep: every screen at 3 widths × 2 text sizes, with 300 cards due
// and long own words. Nothing may stick out sideways, and no card, button
// or row may cut its own text. Screenshots go to test-results/layout/.

test.use({ serviceWorkers: 'block' })

const screens: [string, string][] = [
  ['home', '#/'],
  ['review', '#/review'],
  ['words', '#/words'],
  ['word', '#/word/custom-00000000-0000-4000-8000-000000000002'],
  ['stats', '#/stats'],
  ['settings', '#/settings'],
  ['slideshow', '#/slideshow'],
  ['learn', '#/learn'],
]

async function problems(page: Page) {
  return page.evaluate(() => {
    const out: string[] = []
    // overflow-x: clip keeps the page from scrolling, so measure what sticks out.
    const inScroller = (e: Element) => {
      for (let p = e.parentElement; p && p !== document.body; p = p.parentElement) if (/(auto|scroll)/.test(getComputedStyle(p).overflowX)) return true
      return false
    }
    for (const e of document.querySelectorAll<HTMLElement>('main *')) {
      if (e.closest('.visually-hidden') || inScroller(e)) continue
      const over = e.getBoundingClientRect().right - innerWidth
      if (over > 1) {
        out.push(`${e.tagName.toLowerCase()}.${String(e.className).slice(0, 30)} 「${(e.textContent ?? '').trim().slice(0, 12)}」 sticks out ${Math.round(over)}px`)
        break
      }
    }
    const sel = '.paper, .btn, .option, .list-row, .rec-btn, .chip, .badge, .nav-title, .home-row .btn, .bubble'
    for (const el of document.querySelectorAll<HTMLElement>(sel)) {
      const r = el.getBoundingClientRect()
      if (!r.width || r.bottom < 0 || r.top > innerHeight * 3) continue
      if (r.right > innerWidth + 1 || r.left < -1) out.push(`${el.className} outside the screen`)
      // Text wider than its own box (cut off or overlapping).
      if (el.scrollWidth > el.clientWidth + 2 && getComputedStyle(el).overflowX !== 'auto') out.push(`${el.className.slice(0, 40)} 「${(el.textContent ?? '').trim().slice(0, 20)}」 cut ${el.scrollWidth - el.clientWidth}px`)
    }
    return [...new Set(out)]
  })
}

for (const width of [320, 375, 430])
  for (const big of [false, true])
    test(`no broken layout at ${width}px${big ? ', large text' : ''}`, async ({ page }) => {
      test.setTimeout(150_000)
      await page.setViewportSize({ width, height: 800 })
      await page.addInitScript(() => {
        localStorage.setItem('kotoba-bridge:onboarded', '1')
        localStorage.setItem('kb-release-seen', '9999.12.31')
      })
      await page.route('**/audio/zh/**', (r) => r.abort())
      await page.goto('./?demo=many&extra=40#/')
      const found: string[] = []
      for (const [name, hash] of screens) {
        await page.evaluate((h) => (location.hash = h), hash)
        await page.waitForTimeout(900)
        if (big) await page.addStyleTag({ content: 'html { font-size: 130% !important; }' })
        await page.waitForTimeout(300)
        // Screen transitions finished (looping animations aside).
        await page.waitForFunction(
          () => {
            const mains = document.querySelectorAll('main')
            return mains.length === 1 && getComputedStyle(mains[0]).transform === 'none' && document.getAnimations().every((a) => a.playState !== 'running' || a.effect?.getTiming().iterations === Infinity)
          },
          null,
          { timeout: 8000 },
        )
        for (const p of await problems(page)) found.push(`${name}: ${p}`)
        await page.screenshot({ path: `test-results/layout/${width}${big ? 'L' : ''}-${name}.png` })
      }
      expect(found).toEqual([])
    })
