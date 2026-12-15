import { expect, test, type Page } from '@playwright/test'

// Every button on every screen: its icon is an SVG drawn inside the button,
// no stray text sits in an icon slot, and labels are not clipped. At the
// default text size and at a large one (like a big Dynamic Type setting).

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('kotoba-bridge:onboarded', '1')
    localStorage.setItem('kb-release-seen', '9999.12.31')
  })
  await page.route('**/audio/**/*.mp3', (r) => r.fulfill({ path: 'tests/e2e/fixtures/silence.mp3', contentType: 'audio/mpeg' }))
})

interface Problem {
  screen: string
  button: string
  issue: string
}

async function audit(page: Page, screen: string): Promise<Problem[]> {
  return page.evaluate((screen) => {
    const out: { screen: string; button: string; issue: string }[] = []
    const visible = (el: Element) => {
      const r = el.getBoundingClientRect()
      const st = getComputedStyle(el)
      // Rows far off screen are skipped by content-visibility: not laid out yet.
      const shown = (el as Element & { checkVisibility?: (o: object) => boolean }).checkVisibility?.({ contentVisibilityAuto: true }) ?? true
      return shown && r.width > 0 && r.height > 0 && st.visibility !== 'hidden' && st.display !== 'none'
    }
    for (const b of document.querySelectorAll<HTMLElement>('button, a.list-row, [role="radio"]')) {
      if (!visible(b)) continue
      const name = (b.getAttribute('aria-label') || b.textContent || b.className).trim().slice(0, 30)
      const box = b.getBoundingClientRect()
      for (const icon of b.querySelectorAll<HTMLElement>('.icon')) {
        // An icon slot holds an SVG and nothing else (no text that would render as glyphs).
        if (!icon.querySelector('svg')) out.push({ screen, button: name, issue: 'icon without svg' })
        const text = [...icon.childNodes].filter((n) => n.nodeType === Node.TEXT_NODE && n.textContent!.trim())
        if (text.length) out.push({ screen, button: name, issue: `text in icon: ${text.map((t) => t.textContent).join('')}` })
        const r = icon.getBoundingClientRect()
        if (r.left < box.left - 1 || r.right > box.right + 1 || r.top < box.top - 1 || r.bottom > box.bottom + 1) out.push({ screen, button: name, issue: 'icon outside the button' })
        for (const p of ['::before', '::after']) {
          const c = getComputedStyle(icon, p).content
          if (c && c !== 'none' && c !== 'normal' && c !== '""') out.push({ screen, button: name, issue: `pseudo content ${c}` })
        }
      }
      // Labels fit on their line.
      for (const span of b.querySelectorAll<HTMLElement>(':scope > span:not(.icon)')) {
        if (getComputedStyle(span).whiteSpace === 'nowrap' && span.scrollWidth > span.clientWidth + 1) out.push({ screen, button: name, issue: 'label clipped' })
      }
      if (box.right > innerWidth + 1 || box.left < -1) {
        // Swiped-away cards are off screen on purpose; only flag controls.
        let scroller = false
        for (let e = b.parentElement; e; e = e.parentElement) if (/(auto|scroll)/.test(getComputedStyle(e).overflowX)) scroller = true
        if (!scroller && !b.closest('.swipe-area, .ss-card-wrap')) out.push({ screen, button: name, issue: 'outside the screen' })
      }
    }
    return out
  }, screen)
}

/** Screen transition done: one screen, not moving. */
const settled = (page: Page, name: string) =>
  page.waitForFunction((name) => {
    const mains = document.querySelectorAll('main')
    return mains.length === 1 && mains[0].classList.contains(name) && getComputedStyle(mains[0]).transform === 'none' && document.getAnimations().every((a) => a.playState !== 'running')
  }, name, { timeout: 8000 })

const screens: [string, string, ((p: Page) => Promise<void>)?][] = [
  ['home', './?demo=1#/'],
  ['words', './?demo=1#/words'],
  ['word', './?demo=1#/word/L05-W01', async (p) => {
    await p.getByTestId('record-toggle').click()
  }],
  ['learn', './?demo=1#/learn'],
  ['review', './?demo=1#/review'],
  ['slideshow', './?demo=1#/slideshow'],
  ['stats', './?demo=1#/stats'],
  ['settings', './?demo=1#/settings'],
]

for (const big of [false, true]) {
  test(`no broken buttons on any screen${big ? ' (large text)' : ''}`, async ({ page }) => {
    const problems: Problem[] = []
    for (const [name, url, prep] of screens) {
      await page.goto(url)
      if (big) await page.addStyleTag({ content: 'html { font-size: 130% !important; }' })
      await settled(page, name)
      await prep?.(page)
      // Let screen transitions finish before measuring.
      await settled(page, name)
      await page.waitForTimeout(300)
      problems.push(...(await audit(page, name)))
    }
    expect(problems).toEqual([])
  })
}

test('the 聞く button keeps its icon after playing (the broken-glyph bug)', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: { getUserMedia: async () => ({ getTracks: () => [{ stop() {} }] }) } })
    class FakeRecorder {
      static isTypeSupported = (t: string) => t === 'audio/mp4'
      state = 'inactive'
      mimeType = 'audio/mp4'
      ondataavailable: ((e: { data: Blob }) => void) | null = null
      onstop: (() => void) | null = null
      onerror: (() => void) | null = null
      start() {
        this.state = 'recording'
      }
      requestData() {}
      stop() {
        this.ondataavailable?.({ data: new Blob([new Uint8Array(8000)], { type: 'audio/mp4' }) })
        setTimeout(() => this.onstop?.(), 0)
      }
    }
    ;(window as unknown as { MediaRecorder: unknown }).MediaRecorder = FakeRecorder
  })
  await page.goto('./?demo=1#/word/L05-W01')
  await page.getByTestId('rec-start-word').click()
  await page.waitForTimeout(500)
  await page.getByTestId('rec-stop-word').click()
  const play = page.getByTestId('rec-play-word')
  await play.click()
  await play.click()
  await expect(play.locator('.icon svg')).toHaveCount(1)
  await expect(play.locator('> span:last-child')).toHaveText(/自分/)
  expect(await audit(page, 'word after play')).toEqual([])
  await play.scrollIntoViewIfNeeded()
  await page.screenshot({ path: 'docs/screens/30-pronunciation-fixed.png' })
})
