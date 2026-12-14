import type { App } from '../app'
import { parseBackup } from '../core/backup'
import { exportBackup, importBackup, requestPersistence, saveSettings } from '../store'
import { h } from '../ui/dom'
import { topBar } from '../ui/components'
import { chineseVoices, clipCount, onVoicesReady, setPreferredVoice, speak } from '../ui/speech'
import { voiceQualityLabel } from '../core/audio'

export async function settingsScreen(app: App): Promise<HTMLElement> {
  const s = app.settings
  const save = async () => {
    await saveSettings(s)
    setPreferredVoice(s.voiceURI)
  }

  const scriptSeg = h(
    'div',
    { class: 'segmented', role: 'radiogroup', 'aria-label': '字体' },
    (['simplified', 'traditional'] as const).map((v) =>
      h(
        'button',
        {
          role: 'radio',
          'aria-checked': String(s.script === v),
          class: s.script === v ? 'on' : '',
          'data-testid': `script-${v}`,
          onclick: async () => {
            s.script = v
            await save()
            app.go('settings')
          },
        },
        v === 'simplified' ? '简体字' : '繁體字',
      ),
    ),
  )

  const limitLabel = h('span', { 'aria-live': 'polite', 'data-testid': 'daily-limit' }, `${s.dailyNewLimit}語`)
  const stepper = h(
    'div',
    { class: 'stepper' },
    h('button', { 'aria-label': '減らす', onclick: async () => step(-1) }, '−'),
    limitLabel,
    h('button', { 'aria-label': '増やす', onclick: async () => step(1) }, '＋'),
  )
  async function step(d: number) {
    s.dailyNewLimit = Math.min(20, Math.max(1, s.dailyNewLimit + d))
    limitLabel.textContent = `${s.dailyNewLimit}語`
    await save()
  }

  const autoplay = h('input', { type: 'checkbox', checked: s.audioAutoplay, role: 'switch' })
  autoplay.addEventListener('change', async () => {
    s.audioAutoplay = autoplay.checked
    await save()
  })

  const voiceSelect = h('select', { 'aria-label': '声' })
  function fillVoices() {
    const voices = chineseVoices()
    voiceSelect.replaceChildren(
      h('option', { value: '' }, voices.length ? '自動（中国語・普通話）' : '中国語の声が見つかりません'),
      ...voices.map((v) => h('option', { value: v.voiceURI, selected: v.voiceURI === s.voiceURI }, [v.name, voiceQualityLabel(v), v.lang].filter(Boolean).join('・'))),
    )
  }
  fillVoices()
  onVoicesReady(fillVoices)
  voiceSelect.addEventListener('change', async () => {
    s.voiceURI = voiceSelect.value
    await save()
    speak('你好，我们一起学习中文吧。')
  })

  const status = h('p', { class: 'status', role: 'status' })
  const fileInput = h('input', { type: 'file', accept: 'application/json,.json', hidden: true })
  fileInput.addEventListener('change', async () => {
    const file = fileInput.files?.[0]
    if (!file) return
    try {
      const backup = parseBackup(await file.text())
      if (!confirm(`バックアップ（カード${backup.cards.length}枚）で今の記録を置き換えます。よろしいですか？`)) return
      await importBackup(backup)
      Object.assign(app.settings, backup.settings)
      setPreferredVoice(app.settings.voiceURI)
      status.textContent = '復元しました。'
    } catch (e) {
      status.textContent = (e as Error).message
    } finally {
      fileInput.value = ''
    }
  })

  async function doExport() {
    const backup = await exportBackup()
    const blob = new Blob([JSON.stringify(backup, null, 1)], { type: 'application/json' })
    const name = `kotoba-bridge-${backup.exportedAt.slice(0, 10)}.json`
    const file = new File([blob], name, { type: 'application/json' })
    // On iPhone the share sheet lets the learner save the file to Files or iCloud Drive.
    if (navigator.canShare?.({ files: [file] })) {
      try {
        await navigator.share({ files: [file], title: 'ことばブリッジ バックアップ' })
        status.textContent = 'バックアップを書き出しました。'
        return
      } catch {
        // Fall through to download.
      }
    }
    const url = URL.createObjectURL(blob)
    h('a', { href: url, download: name }).click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
    status.textContent = 'バックアップを書き出しました。'
  }

  const persisted = await requestPersistence()

  return h(
    'main',
    { class: 'screen settings' },
    topBar('設定', () => app.go(''), 'back'),
    h('section', { class: 'group' }, h('h3', {}, '文字'), scriptSeg),
    h(
      'section',
      { class: 'group' },
      h('h3', {}, '学習'),
      h('div', { class: 'row' }, h('span', {}, '1日の新しい単語'), stepper),
      h('label', { class: 'row' }, h('span', {}, '発音を自動で再生'), autoplay),
      h('label', { class: 'row col' }, h('span', {}, '声'), voiceSelect),
      h(
        'p',
        { class: 'small', 'data-testid': 'voice-tip' },
        clipCount() > 0
          ? `録音済みの音声（${clipCount()}件）がある単語と例文は、その音声で再生します。ほかはここで選んだ声を使います。`
          : 'ここで選んだ声で読み上げます。',
        h('br'),
        'もっと自然な声にするには：iPhoneの「設定」→「アクセシビリティ」→「読み上げコンテンツ」→「声」→「中国語」で、「拡張」または「プレミアム」の声をダウンロードしてください。',
      ),
    ),
    h(
      'section',
      { class: 'group' },
      h('h3', {}, '記録のバックアップ'),
      h('div', { class: 'row buttons' }, h('button', { class: 'btn blue small', onclick: doExport }, '書き出す'), h('button', { class: 'btn gray small', onclick: () => fileInput.click() }, '復元する')),
      fileInput,
      status,
    ),
    h(
      'section',
      { class: 'group' },
      h('h3', {}, '使い方'),
      h('button', { class: 'btn gray small', 'data-testid': 'settings-welcome', onclick: () => app.go('welcome') }, 'はじめにもどる（そら先生の説明）'),
    ),
    h(
      'section',
      { class: 'group notice' },
      h('h3', {}, 'データについて'),
      h(
        'p',
        {},
        '学習の記録はこの iPhone のブラウザの中だけに保存されます。ホーム画面のアイコンを削除したり、Safari のWebサイトデータを消去したりすると、記録も消えます。ときどき「書き出す」で記録を保存してください。',
      ),
      h('p', { class: 'small' }, persisted ? '保存領域：保護されています。' : '保存領域：ブラウザが必要に応じて削除する可能性があります。'),
    ),
  )
}
