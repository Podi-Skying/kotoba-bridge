import { openSheet } from '../ui/sheet'
import { PERMISSION_HELP } from '../ui/recordPanel'
import { setVoiceDefault, voiceDefault } from '../recordings/voice'
import { showReleaseNote } from '../ui/releaseNote'
import type { App } from '../app'
import { parseBackup } from '../core/backup'
import { voiceQualityLabel } from '../core/audio'
import { exportBackup, importBackup, requestPersistence, saveSettings } from '../store'
import { h, icons, svg } from '../ui/dom'
import { chevron, listRow, listSection, rowIcon, segmented, stepper, toggle, topBar } from '../ui/components'
import { chineseVoices, clipCount, onVoicesReady, setPreferredVoice, speak } from '../ui/speech'
import { setSoundsEnabled } from '../ui/sound'
import { accountSection } from './account'
import { allCards } from '../store'
import { loadReminderPrefs, saveReminderPrefs } from '../core/reminderPrefs'
import { icsFileName, REMINDER_TIMES } from '../core/ics'
import { updateBadge } from '../ui/reminder'
import { dueCards } from '../core/leitner'
import { disablePush, enablePush, pushOn, pushSchedule, pushSupport, refreshPush } from '../push/push'

/** Settings as an iOS grouped list on paper. */
export async function settingsScreen(app: App): Promise<HTMLElement> {
  const s = app.settings
  const save = async () => {
    await saveSettings(s)
    setPreferredVoice(s.voiceURI)
    setSoundsEnabled(s.sounds)
  }

  const status = h('p', { class: 'list-status', role: 'status' })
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
      setSoundsEnabled(app.settings.sounds)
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

  const voiceValue = h('span', { class: 'list-value', 'data-testid': 'voice-value' })
  const showVoice = () => {
    const v = chineseVoices().find((x) => x.voiceURI === s.voiceURI)
    voiceValue.textContent = v ? v.name : '自動'
  }
  showVoice()
  onVoicesReady(showVoice)

  const persisted = await requestPersistence()
  // Everything async happens before the account section is made: it stops
  // listening to the sync if it is not on screen when the status changes.
  const reminders = await reminderSection(app)
  const bar = topBar({ title: '設定', back: { label: 'ホーム', onClick: () => app.go('') } })

  return h(
    'main',
    { class: 'screen settings' },
    bar.el,
    accountSection(),
    listSection(
      '文字',
      [
        h(
          'div',
          { class: 'list-row control' },
          segmented(
            '字体',
            [
              { value: 'simplified', label: '简体字', testId: 'script-simplified' },
              { value: 'traditional', label: '繁體字', testId: 'script-traditional' },
            ],
            s.script,
            async (v) => {
              s.script = v
              await save()
            },
          ),
        ),
      ],
      '中国本土は简体字、台湾・香港は繁體字です。',
    ),
    listSection(
      '学習',
      [
        listRow('1日の新しい単語', stepper('1日の新しい単語', s.dailyNewLimit, 1, 20, (n) => `${n}語`, async (n) => {
          s.dailyNewLimit = n
          await save()
        })),
        h(
          'div',
          { class: 'list-row control stacked' },
          h('span', { class: 'list-label' }, '1回の復習'),
          segmented(
            '1回の復習',
            ([10, 20, 30] as const).map((n) => ({ value: String(n), label: `${n}枚`, testId: `review-round-${n}` })),
            String(s.reviewRound),
            async (v) => {
              s.reviewRound = Number(v)
              await save()
            },
          ),
        ),
        listRow('発音を自動で再生', toggle('発音を自動で再生', s.audioAutoplay, async (on) => {
          s.audioAutoplay = on
          await save()
        }, 'autoplay')),
        listRow('正解・不正解の音', toggle('正解・不正解の音', s.sounds, async (on) => {
          s.sounds = on
          await save()
        }, 'sounds')),
        listRow('声', h('span', { class: 'list-accessory-inner' }, voiceValue, chevron()), { onclick: () => app.go('settings/voice'), 'data-testid': 'voice-row' }),
        h(
          'div',
          { class: 'list-row control stacked' },
          h('span', { class: 'list-label' }, '発音の再生'),
          segmented(
            '発音の再生',
            [
              { value: 'ai', label: 'いつも AI', testId: 'voice-default-ai' },
              { value: 'own', label: '録音があれば自分の声', testId: 'voice-default-own' },
            ],
            voiceDefault(),
            (v) => setVoiceDefault(v),
          ),
        ),
      ],
      h(
        'span',
        { 'data-testid': 'voice-tip' },
        clipCount() > 0 ? `単語と例文は 録音済みの音声（${clipCount()}件）で再生します。` : '',
        '「録音があれば自分の声」にすると、発音れんしゅうで保存した自分の録音で再生します（単語ごとに変えることもできます。ゆっくり再生は AI の声です）。',
        h('br'),
        'もっと自然な声にするには：iPhoneの「設定」→「アクセシビリティ」→「読み上げコンテンツ」→「声」→「中国語」で「拡張」か「プレミアム」の声をダウンロードしてください。',
      ),
    ),
    reminders,
    listSection(
      '記録のバックアップ',
      [
        listRow(h('span', { class: 'row-with-icon' }, rowIcon('share', 'blue'), '記録を書き出す'), chevron(), { onclick: doExport, 'data-testid': 'export' }),
        listRow(h('span', { class: 'row-with-icon' }, rowIcon('restore', 'wood'), 'バックアップから復元'), chevron(), { onclick: () => fileInput.click(), 'data-testid': 'restore' }),
      ],
      h(
        'span',
        {},
        status,
        'Google でログインしていないときは、記録は この iPhone の中だけに保存されます。ホーム画面のアイコンを削除したり、Safari のWebサイトデータを消去したりすると、記録も消えます。ときどき書き出して保存してください。',
        h('br'),
        persisted ? '保存領域：保護されています。' : '保存領域：ブラウザが必要に応じて削除する可能性があります。',
      ),
    ),
    fileInput,
    listSection('使い方', [
      listRow(h('span', { class: 'row-with-icon' }, rowIcon('paw', 'gold'), 'はじめにもどる（そら先生の説明）'), chevron(), { onclick: () => app.go('welcome'), 'data-testid': 'settings-welcome' }),
      listRow(h('span', { class: 'row-with-icon' }, rowIcon('mic', 'red'), '発音れんしゅう（録音）'), chevron(), { onclick: () => recordingHelp(), 'data-testid': 'settings-rec-help' }),
      listRow(h('span', { class: 'row-with-icon' }, rowIcon('bell', 'gold'), '更新のおしらせ'), chevron(), { onclick: () => showReleaseNote(), 'data-testid': 'settings-release' }),
      listRow(h('span', { class: 'row-with-icon' }, rowIcon('book', 'wood'), 'プライバシーポリシー'), chevron(), {
        onclick: () => location.assign(`${import.meta.env.BASE_URL}privacy.html`),
        'data-testid': 'privacy',
      }),
    ]),
  )
}

/** The help that used to sit under the recorder: kept here so the cards stay calm. */
function recordingHelp() {
  const p = (t: string) => h('p', { class: 'wf-hint' }, t)
  openSheet({
    title: '発音れんしゅう（録音）',
    testId: 'rec-help-sheet',
    doneLabel: '閉じる',
    children: [
      p('カードの「録音」を押して、お手本のように言ってみましょう。「止める」で終わり、「自分」で聞きくらべ、「保存」で残せます。'),
      p('録音は練習用で、ボックスや成績には影響しません。この iPhone に保存され、Google でログインしていると あなたの Google ドライブ（このアプリ専用の見えないフォルダ）にも保存されます。記録のバックアップファイルには入りません。'),
      p('お手本の声：スピーカーのボタンを長押しすると、そのカードだけ「AI の声／自分の声」を選べます。まとめて変えるときは、上の「発音の再生」で。ゆっくり再生は いつも AI の声です。'),
      p('通話中（FaceTime など）は マイクが使えません。通話が終わってから録音してください。'),
      p(PERMISSION_HELP),
    ],
  })
}

/** リマインダー: そら's messages on the home screen, the icon badge and a daily calendar reminder. */
async function reminderSection(app: App): Promise<HTMLElement> {
  const prefs = loadReminderPrefs()
  const cards = await allCards()

  const calendarLink = h(
    'a',
    { class: 'list-row tappable', href: '', target: '_blank', rel: 'noopener', 'data-testid': 'calendar' },
    h('span', { class: 'list-label' }, h('span', { class: 'row-with-icon' }, rowIcon('calendar', 'red'), 'カレンダーに毎日の予定を追加')),
    h('span', { class: 'list-accessory' }, chevron()),
  )
  const setLink = () => calendarLink.setAttribute('href', `${import.meta.env.BASE_URL}calendar/${icsFileName(prefs.time)}`)
  setLink()

  const time = h(
    'select',
    { class: 'time-select', 'aria-label': 'リマインダーの時刻', 'data-testid': 'reminder-time' },
    REMINDER_TIMES.map((t) => h('option', { value: t, selected: t === prefs.time }, t)),
  )
  const pushInfo = () => ({ time: prefs.time, days: pushSchedule(app.lesson, cards, app.settings.script, new Date()) })
  time.addEventListener('change', () => {
    prefs.time = time.value
    saveReminderPrefs({ ...loadReminderPrefs(), time: prefs.time })
    setLink()
    void refreshPush(pushInfo())
  })

  // Real notifications: only in the app added to the Home Screen (iOS 16.4+).
  const support = pushSupport()
  const pushStatus = h('span', { class: 'list-status', role: 'status', 'data-testid': 'push-status' })
  const pushRow =
    support === 'ok'
      ? listRow(h('span', { class: 'row-with-icon' }, rowIcon('bell', 'gold'), '通知（毎日この時刻に）'), toggle('通知', pushOn(), async (on) => {
          pushStatus.textContent = on ? '登録しています…' : ''
          if (on) {
            const err = await enablePush(pushInfo())
            pushStatus.textContent = err ?? '通知をオンにしました。復習がある日に そら先生が お知らせします。'
            if (err) pushToggle.setAttribute('aria-checked', 'false')
          } else {
            await disablePush()
            pushStatus.textContent = '通知をオフにしました。サーバーの登録も 消しました。'
          }
        }, 'push-on'))
      : ''
  const pushToggle = (pushRow ? pushRow.querySelector('.switch') : null) ?? h('span')
  const pushNote =
    support === 'home-screen'
      ? '通知を受け取るには：Safariの共有ボタン →「ホーム画面に追加」→ ホーム画面の「ことば」から開いて、ここで通知をオンにしてください（iOS 16.4以降）。'
      : support === 'ok'
        ? '通知は 復習がある日だけ届きます。サーバーには 名前やメールは送りません（くわしくはプライバシーポリシー）。'
        : ''

  return listSection(
    'リマインダー',
    [
      listRow('そら先生のメッセージ', toggle('そら先生のメッセージ', prefs.on, (on) => {
        saveReminderPrefs({ ...loadReminderPrefs(), on })
        updateBadge(on ? dueCards(cards, new Date()).length : 0)
      }, 'reminder-on')),
      listRow('時刻', time),
      pushRow,
      calendarLink,
    ],
    h(
      'span',
      {},
      pushStatus,
      pushNote ? h('span', { 'data-testid': 'push-note' }, pushNote, h('br')) : '',
      'そら先生のメッセージは 毎回ランダムにかわります。どれが出るかは お楽しみ（30種類、今の単語や 連続日数に合わせて）。ホーム画面に追加したアプリでは、アイコンに 残りの復習の数も出ます（通知を許可したとき）。',
      h('br'),
      'カレンダー：上のボタンを押す →「カレンダーに追加」→「完了」。毎日 えらんだ時刻に iPhone が お知らせします。時刻を変えたときは、もう一度 追加してください（古い予定は カレンダーで削除できます）。',
    ),
  )
}

/** Voice picker: a list with a checkmark, like iOS. */
export function voiceScreen(app: App): HTMLElement {
  const s = app.settings
  const list = h('div', { class: 'list', role: 'radiogroup', 'aria-label': '声' })
  function fill() {
    const voices = chineseVoices()
    const options = [{ uri: '', label: '自動（中国語・普通話）', sub: voices.length ? '' : '中国語の声が見つかりません' }].concat(
      voices.map((v) => ({ uri: v.voiceURI, label: v.name, sub: [voiceQualityLabel(v), v.lang].filter(Boolean).join('・') })),
    )
    // Some devices list the same voice twice; show it once (keep the chosen one).
    const seen = new Set<string>()
    const unique = options.filter((o) => {
      const key = `${o.label}|${o.sub}`
      if (seen.has(key) && o.uri !== s.voiceURI) return false
      seen.add(key)
      return true
    })
    list.replaceChildren(
      ...unique.map((o) =>
        h(
          'button',
          {
            class: 'list-row tappable',
            role: 'radio',
            'aria-checked': String(o.uri === s.voiceURI),
            onclick: async () => {
              s.voiceURI = o.uri
              await saveSettings(s)
              setPreferredVoice(s.voiceURI)
              fill()
              speak('你好，我们一起学习中文吧。')
            },
          },
          h('span', { class: 'list-label' }, o.label, o.sub ? h('small', {}, o.sub) : null),
          h('span', { class: 'list-check' }, o.uri === s.voiceURI ? svg(icons.checkmark) : null),
        ),
      ),
    )
  }
  fill()
  onVoicesReady(fill)
  const bar = topBar({ title: '声', back: { label: '設定', onClick: () => app.go('settings') } })
  return h(
    'main',
    { class: 'screen settings' },
    bar.el,
    h('section', { class: 'list-section' }, list, h('div', { class: 'list-footer' }, '選ぶと 試しに 読み上げます。録音済みの単語と例文は 録音の声で再生します。')),
  )
}
