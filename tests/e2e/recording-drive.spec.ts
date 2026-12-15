import { expect, test, type Page } from '@playwright/test'

// 発音れんしゅう saved to the learner's Google Drive, with Google mocked
// and a fake microphone.

interface DriveFile {
  id: string
  appProperties: Record<string, string>
}
interface Mock {
  recordings: DriveFile[]
  deleted: string[]
  downloads: string[]
}

async function setup(page: Page, opts: { tokenValid?: boolean; recordings?: DriveFile[] } = {}): Promise<Mock> {
  const mock: Mock = { recordings: opts.recordings ?? [], deleted: [], downloads: [] }
  let n = 0
  await page.addInitScript((valid) => {
    localStorage.setItem('kotoba-bridge:onboarded', '1'); localStorage.setItem('kb-release-seen', '9999.12.31')
    localStorage.setItem('kb-sync-account', JSON.stringify({ email: 'aya@example.com', name: 'Aya' }))
    localStorage.setItem('kb-google-token', JSON.stringify({ value: 'test-token', until: valid ? Date.now() + 3_600_000 : Date.now() - 1000 }))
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
        this.state = 'inactive'
        this.ondataavailable?.({ data: new Blob([new Uint8Array(8000)], { type: 'audio/mp4' }) })
        setTimeout(() => this.onstop?.(), 0)
      }
    }
    ;(window as unknown as { MediaRecorder: unknown }).MediaRecorder = FakeRecorder
  }, opts.tokenValid ?? true)
  await page.route('https://www.googleapis.com/**', async (route) => {
    const req = route.request()
    const url = req.url()
    if (url.includes('/oauth2/v3/userinfo')) return route.fulfill({ json: { email: 'aya@example.com', name: 'Aya' } })
    if (req.method() === 'POST' && url.includes('/upload/drive/v3/files')) {
      const body = req.postDataBuffer()?.toString('latin1') ?? ''
      const meta = JSON.parse(body.split('\r\n\r\n')[1].split('\r\n--')[0])
      if (meta.appProperties?.kb === 'recording') {
        const id = `rec-${++n}`
        mock.recordings.push({ id, appProperties: meta.appProperties })
        return route.fulfill({ json: { id } })
      }
      return route.fulfill({ json: { id: 'sync-file' } })
    }
    if (req.method() === 'DELETE') {
      const id = url.split('/files/')[1].split('?')[0]
      mock.deleted.push(id)
      mock.recordings = mock.recordings.filter((r) => r.id !== id)
      return route.fulfill({ status: 204, body: '' })
    }
    if (url.includes('/drive/v3/files?')) {
      const q = decodeURIComponent(new URL(url).searchParams.get('q') ?? '')
      return route.fulfill({ json: { files: q.includes("'recording'") ? mock.recordings : [] } })
    }
    if (url.includes('alt=media')) {
      const id = url.split('/files/')[1].split('?')[0]
      mock.downloads.push(id)
      return route.fulfill({ body: Buffer.alloc(6000, 1), contentType: 'audio/mp4' })
    }
    return route.fulfill({ status: 404, json: {} })
  })
  await page.route('**/audio/**/*.mp3', (r) => r.abort())
  return mock
}

test.use({ serviceWorkers: 'block' })

const record = async (page: Page, kind: 'word' | 'sentence') => {
  await page.getByTestId(`rec-start-${kind}`).or(page.getByTestId(`rec-again-${kind}`)).click()
  await page.waitForTimeout(500)
  await page.getByTestId(`rec-stop-${kind}`).click()
  await expect(page.getByTestId(`rec-status-${kind}`)).toContainText('まだ保存していません')
}

const stored = (page: Page) =>
  page.evaluate(
    () =>
      new Promise<{ key: string; saved: boolean; driveFileId?: string; owner?: string }[]>((resolve) => {
        const req = indexedDB.open('kotoba-bridge-recordings')
        req.onsuccess = () => {
          const g = req.result.transaction('recordings').objectStore('recordings').getAll()
          g.onsuccess = () => resolve(g.result.map(({ key, saved, driveFileId, owner }) => ({ key, saved, driveFileId, owner })))
        }
      }),
  )

test('save to Drive, record again replaces the file, delete removes it', async ({ page }) => {
  const mock = await setup(page)
  await page.goto('./?demo=1#/word/L05-W01')
  await page.getByTestId('rec-toggle').click()
  await expect(page.locator('.rec-body .rec-note')).toContainText('Google ドライブ')
  await record(page, 'word')
  await page.getByTestId('rec-save-word').click()
  await expect(page.getByTestId('rec-status-word')).toContainText('Google ドライブに保存しました')
  expect(mock.recordings).toHaveLength(1)
  expect(mock.recordings[0].appProperties).toMatchObject({ kb: 'recording', wordId: 'L05-W01', kind: 'word', mimeType: 'audio/mp4', languageCode: 'zh-CN' })
  expect(await stored(page)).toEqual([{ key: 'L05-W01|word', saved: true, driveFileId: 'rec-1', owner: 'aya@example.com' }])

  await record(page, 'word')
  await page.getByTestId('rec-save-word').click()
  await expect(page.getByTestId('rec-status-word')).toContainText('Google ドライブに保存しました')
  expect(mock.recordings.map((r) => r.id)).toEqual(['rec-2'])
  expect(mock.deleted).toEqual(['rec-1'])

  page.once('dialog', (d) => {
    expect(d.message()).toContain('Google ドライブからも消えます')
    void d.accept()
  })
  await page.getByTestId('rec-delete-word').click()
  await expect(page.getByTestId('rec-status-word')).toHaveText('まだ録音していません')
  expect(mock.recordings).toHaveLength(0)
  expect(await stored(page)).toEqual([])
})

test('a recording saved on another device downloads when played', async ({ page }) => {
  const mock = await setup(page, {
    recordings: [{ id: 'other-1', appProperties: { kb: 'recording', wordId: 'L05-W02', kind: 'sentence', languageCode: 'zh-CN', mimeType: 'audio/mp4', durationMs: '2300', createdAt: '2026-12-15T01:00:00.000Z' } }],
  })
  await page.goto('./?demo=1#/word/L05-W02')
  await page.getByTestId('rec-toggle').click()
  await expect(page.getByTestId('rec-status-sentence')).toHaveText('Google ドライブに保存しました（0:02）')
  await expect(page.getByTestId('rec-status-word')).toHaveText('まだ録音していません')
  expect(mock.downloads).toEqual([]) // nothing downloaded until played
  await page.getByTestId('rec-play-sentence').click()
  await expect.poll(() => mock.downloads).toEqual(['other-1'])
  await expect.poll(async () => (await stored(page))[0]).toEqual({ key: 'L05-W02|sentence', saved: true, driveFileId: 'other-1', owner: 'aya@example.com' })
})

test('expired sign-in: the draft stays, one tap signs in again', async ({ page }) => {
  const mock = await setup(page, { tokenValid: false })
  await page.goto('./?demo=1#/word/L05-W03')
  await page.getByTestId('rec-toggle').click()
  await record(page, 'word')
  await page.getByTestId('rec-save-word').click()
  await expect(page.getByTestId('rec-status-word')).toContainText('ログインの期限が切れました')
  await expect(page.getByTestId('rec-sign-in-word')).toBeVisible()
  await expect(page.getByTestId('rec-play-word')).toBeVisible()
  expect(mock.recordings).toHaveLength(0)
  expect(await stored(page)).toEqual([{ key: 'L05-W03|word', saved: false, driveFileId: undefined, owner: undefined }])
})

test("another account's recordings stay hidden", async ({ page }) => {
  await setup(page)
  await page.goto('./?demo=1#/words')
  await page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        const req = indexedDB.open('kotoba-bridge-recordings', 1)
        req.onupgradeneeded = () => req.result.createObjectStore('recordings', { keyPath: 'key' })
        req.onsuccess = () => {
          const tx = req.result.transaction('recordings', 'readwrite')
          tx.objectStore('recordings').put({ key: 'L05-W04|word', wordId: 'L05-W04', kind: 'word', languageCode: 'zh-CN', data: new ArrayBuffer(6000), mimeType: 'audio/mp4', durationMs: 1500, bytes: 6000, createdAt: '2026-12-15', saved: true, driveFileId: 'kai-1', owner: 'kai@example.com' })
          tx.oncomplete = () => resolve()
        }
      }),
  )
  await page.evaluate(() => (location.hash = '#/word/L05-W04'))
  await page.getByTestId('rec-toggle').click()
  await expect(page.getByTestId('rec-status-word')).toHaveText('まだ録音していません')
})
