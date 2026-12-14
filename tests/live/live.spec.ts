import { expect, test } from '@playwright/test'

test('live site: assets, manifest, service worker, learn flow, offline', async ({ page, context, request, baseURL }) => {
  await page.addInitScript(() => localStorage.setItem('kotoba-bridge:onboarded', '1'))
  await page.goto('./')
  await expect(page.getByRole('heading', { name: 'ことばブリッジ' })).toBeVisible()

  const manifest = await request.get(new URL('manifest.webmanifest', baseURL).href)
  expect(manifest.status()).toBe(200)
  const m = await manifest.json()
  expect(m.start_url).toBe('/kotoba-bridge/')
  expect(m.scope).toBe('/kotoba-bridge/')
  for (const icon of [...m.icons.map((i: { src: string }) => i.src), 'apple-touch-icon.png', 'favicon.svg']) {
    expect((await request.get(new URL(icon, baseURL).href)).status(), icon).toBe(200)
  }

  const scope = await page.evaluate(async () => (await navigator.serviceWorker.ready).scope)
  expect(scope).toBe('https://podi-skying.github.io/kotoba-bridge/')

  await page.screenshot({ path: 'docs/screens/live-home.png' })

  await page.getByTestId('home-learn').click()
  await expect(page.getByTestId('pair-card')).toBeVisible()
  for (let i = 0; i < 5; i++) await page.getByTestId('learn-next').click()
  await expect(page.getByTestId('matching-title')).toBeVisible()

  await page.goto('./')
  await page.reload()
  await context.setOffline(true)
  await page.reload()
  await expect(page.getByRole('heading', { name: 'ことばブリッジ' })).toBeVisible()
  // Pronunciation clips come from the service worker cache while offline.
  const clip = await page.evaluate(async () => {
    const r = await fetch('audio/zh/L05-W01.mp3')
    return { ok: r.ok, type: r.headers.get('content-type'), size: (await r.arrayBuffer()).byteLength }
  })
  expect(clip.ok).toBe(true)
  expect(clip.size).toBeGreaterThan(1000)
  await context.setOffline(false)
})
