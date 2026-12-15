import { expect as baseExpect, test, type Page } from '@playwright/test'

// Google sign-in and Drive sync, with Google's servers mocked: the sign-in
// page answers by sending the browser straight back with a token, and the
// Drive API keeps one file in memory.

// Far ahead, so the cloud copy of these cards is always the newer one whatever day the test runs.
const CLOUD_NEWER = '2099-01-01T00:00:00.000Z'
const remoteSnapshot = {
  app: 'kotoba-bridge',
  version: 1,
  savedAt: '2026-12-14T08:00:00.000Z',
  cards: [
    { id: 'L05-W01|zhToJa', wordId: 'L05-W01', skill: 'zhToJa', box: 3, dueDay: '2000-01-01', createdDay: '2000-01-01', updatedAt: CLOUD_NEWER },
    { id: 'L05-W01|jaToZh', wordId: 'L05-W01', skill: 'jaToZh', box: 2, dueDay: '2000-01-01', createdDay: '2000-01-01', updatedAt: CLOUD_NEWER },
    { id: 'L05-W02|zhToJa', wordId: 'L05-W02', skill: 'zhToJa', box: 4, dueDay: '2999-01-01', createdDay: '2000-01-01', updatedAt: CLOUD_NEWER },
  ],
  logs: [{ id: 'remote-1', cardId: 'L05-W01|zhToJa', wordId: 'L05-W01', skill: 'zhToJa', correct: true, isPractice: false, mode: 'review', boxBefore: 2, boxAfter: 3, answeredAt: '2026-12-14T08:00:00.000Z' }],
  settings: { script: 'traditional', dailyNewLimit: 7, audioAutoplay: true, voiceURI: 'other-device', sounds: true, updatedAt: '2026-12-14T08:00:00.000Z' },
}

interface Mock {
  uploads: { cards: unknown[]; logs: unknown[]; settings: { dailyNewLimit: number } }[]
  file: unknown | null
}

async function mockGoogle(page: Page, opts: { file?: unknown; scope?: string } = {}): Promise<Mock> {
  const mock: Mock = { uploads: [], file: opts.file ?? null }
  await page.route('https://accounts.google.com/**', async (route) => {
    const q = new URL(route.request().url()).searchParams
    const scope = opts.scope ?? 'https://www.googleapis.com/auth/drive.appdata openid email profile'
    const back = `${q.get('redirect_uri')}#access_token=test-token&token_type=Bearer&expires_in=3599&scope=${encodeURIComponent(scope)}&state=${q.get('state')}`
    await route.fulfill({ contentType: 'text/html', body: `<script>location.replace(${JSON.stringify(back)})</script>` })
  })
  await page.route('https://www.googleapis.com/**', async (route) => {
    const req = route.request()
    const url = req.url()
    if (url.includes('/oauth2/v3/userinfo')) return route.fulfill({ json: { email: 'aya@example.com', name: 'Aya' } })
    if (url.includes('/upload/drive/v3/files')) {
      const body = req.postData() ?? ''
      const json = req.method() === 'PATCH' ? body : body.split('\r\n\r\n').slice(-1)[0].split('\r\n--')[0]
      const snap = JSON.parse(json)
      mock.uploads.push(snap)
      mock.file = snap
      return route.fulfill({ json: { id: 'file-1' } })
    }
    if (url.includes('/drive/v3/files?')) return route.fulfill({ json: { files: mock.file ? [{ id: 'file-1' }] : [] } })
    if (url.includes('/drive/v3/files/file-1?alt=media')) return route.fulfill({ json: mock.file })
    return route.fulfill({ status: 404, json: {} })
  })
  await page.route('https://oauth2.googleapis.com/**', (route) => route.fulfill({ status: 200, body: '' }))
  return mock
}

// The round trip through the sign-in page reloads the app.
const expect = baseExpect.configure({ timeout: 15_000 })
// The service worker's own fetches would get past the mocked Google routes.
test.use({ actionTimeout: 15_000, serviceWorkers: 'block' })

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => { localStorage.setItem('kotoba-bridge:onboarded', '1'); localStorage.setItem('kb-release-seen', '9999.12.31') })
})

test('sign in with Google on a new iPhone brings the progress from Drive', async ({ page }) => {
  const mock = await mockGoogle(page, { file: remoteSnapshot })
  await page.goto('./#/settings')
  await expect(page.getByTestId('google-sign-in')).toBeVisible()
  await page.waitForTimeout(400)
  await page.screenshot({ path: 'docs/screens/13-account-signed-out.png' })
  await page.getByTestId('google-sign-in').click()
  // Back from Google: settings show the account and the time of the sync.
  await expect(page.getByTestId('account-email')).toContainText('aya@example.com')
  await expect(page.getByTestId('last-sync')).toContainText('最終同期')
  await expect(page).not.toHaveURL(/access_token/)
  expect(mock.uploads.length).toBeGreaterThan(0)
  expect(mock.uploads.at(-1)!.cards).toHaveLength(3)
  // Settings came over too (but not the other device's voice).
  await expect(page.getByTestId('script-traditional')).toHaveAttribute('aria-checked', 'true')
  await expect(page.getByTestId('daily-limit')).toHaveText('7語')
  await page.waitForTimeout(400)
  await page.screenshot({ path: 'docs/screens/14-account-signed-in.png' })
  await page.getByTestId('close').click()
  await expect(page.getByTestId('due-count')).toHaveText('2')
})

test('answers on this device are merged into Drive, not overwritten', async ({ page }) => {
  const mock = await mockGoogle(page, { file: remoteSnapshot })
  await page.goto('./?demo=1#/settings')
  await page.getByTestId('google-sign-in').click()
  await expect(page.getByTestId('account-email')).toContainText('aya@example.com')
  await expect.poll(() => mock.uploads.length).toBeGreaterThan(0)
  const up = mock.uploads.at(-1)!
  // Demo has 12 cards (6 words x 2); the cloud adds none new but its newer W01/W02 cards win.
  expect(up.cards.length).toBe(12)
  const w01 = (up.cards as { id: string; box: number }[]).find((c) => c.id === 'L05-W01|zhToJa')!
  expect(w01.box).toBe(3)
  expect(up.logs).toHaveLength(1)
})

test('first sign-in with an empty Drive uploads this device', async ({ page }) => {
  const mock = await mockGoogle(page)
  await page.goto('./?demo=1#/settings')
  await page.getByTestId('google-sign-in').click()
  await expect(page.getByTestId('account-email')).toBeVisible()
  await expect.poll(() => mock.uploads.length).toBe(1)
  expect(mock.uploads[0].cards).toHaveLength(12)
  // Sign out keeps the progress on this iPhone.
  await page.getByTestId('sign-out').click()
  await expect(page.getByTestId('google-sign-in')).toBeVisible()
  await page.getByTestId('close').click()
  await expect(page.getByTestId('due-count')).toHaveText('4')
})

test('Drive box left unticked: explains in Japanese and asks again', async ({ page }) => {
  await mockGoogle(page, { scope: 'openid email profile' })
  await page.goto('./#/settings')
  await page.getByTestId('google-sign-in').click()
  await expect(page.getByTestId('sync-status')).toContainText('ドライブ')
  await expect(page.getByTestId('google-sign-in')).toBeVisible()
})

test('an expired login waits for one tap on 「もう一度ログイン」', async ({ page }) => {
  await mockGoogle(page, { file: remoteSnapshot })
  await page.addInitScript(() => {
    localStorage.setItem('kb-sync-account', JSON.stringify({ email: 'aya@example.com', name: 'Aya' }))
    localStorage.setItem('kb-sync-last-at', JSON.stringify('2026-12-14T08:00:00.000Z'))
  })
  await page.goto('./#/settings')
  await expect(page.getByTestId('sign-in-again')).toBeVisible()
  await expect(page.getByTestId('sync-status')).toContainText('もう一度ログイン')
  await page.getByTestId('sign-in-again').click()
  await expect(page.getByTestId('sync-now')).toBeVisible()
  await expect(page.getByTestId('sync-status')).toBeEmpty()
})

test('offline: the app keeps working without Google', async ({ page, context }) => {
  await page.goto('./')
  await context.setOffline(true)
  await page.getByTestId('home-learn').click()
  await expect(page.getByTestId('pair-card')).toBeVisible()
  await context.setOffline(false)
})

test('privacy policy is linked from Settings', async ({ page }) => {
  await page.goto('./#/settings')
  await page.getByTestId('privacy').click()
  await expect(page.getByRole('heading', { level: 1 })).toContainText('プライバシーポリシー')
  await expect(page.locator('#en')).toContainText('drive.appdata')
})
