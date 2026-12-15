// 発音れんしゅう: record yourself saying the word and the example, listen
// back, record again, save or delete. A separate component from the
// standard audio (speech.ts): it never plays or replaces the app's clips,
// and never changes boxes.

import { canRecord, startRecording, stopActiveRecording, type Session, type StartError } from '../recordings/recorder'
import { reducedMotion, spring } from './motion'
import { clock, limitFor, MIN_BYTES, MIN_DURATION_MS, next, STATUS_TEXT, type RecEvent, type RecordingKind, type RecState } from '../recordings/machine'
import { deleteRecording, getRecording, markSaved, putRecording, type UserRecording } from '../recordings/store'
import { cloudAccount, deleteFromDrive, downloadFromDrive, needsSignIn, remoteIndex, saveToDrive } from '../recordings/cloud'
import { visibleTo, type RemoteRecording } from '../recordings/remote'
import { signIn } from '../sync/sync'
import { hasOwnVoice, ownVoiceMissing, refreshOwnVoices, setVoiceOverride, voiceDefault, voiceOverride } from '../recordings/voice'
import { segmented } from './components'
import { stopSpeech } from './speech'
import { h, icons, svg } from './dom'

const KIND_LABEL: Record<RecordingKind, string> = { word: '単語', sentence: '例文' }

const PERMISSION_HELP =
  'マイクを許可するには：iPhoneの「設定」→「アプリ」→「Safari」→「マイク」を「確認」か「許可」にして、このページをもう一度開いてください。ホーム画面のアプリでも同じ設定です。'

let playing: HTMLAudioElement | null = null
function stopPlayback() {
  if (playing) {
    playing.pause()
    URL.revokeObjectURL(playing.src)
    playing.dispatchEvent(new Event('ended'))
    playing = null
  }
}

/** One slot: the word or the example sentence of one card. */
function recordRow(wordId: string, kind: RecordingKind): HTMLElement {
  const limit = limitFor(kind)
  let state: RecState = canRecord() ? 'idle' : 'unsupported'
  let rec: UserRecording | undefined
  /** Saved in Drive but not downloaded to this device yet. */
  let remote: RemoteRecording | undefined
  /** Why the last save failed: the Google sign-in ran out, or anything else. */
  let failure: 'sign-in' | 'other' | null = null
  /** The Drive file a new recording replaces once saved. */
  let previousRemoteId: string | undefined
  let session: Session | null = null
  let elapsed = 0

  const status = h('p', { class: 'rec-status', role: 'status', 'aria-live': 'polite', 'data-testid': `rec-status-${kind}` })
  const time = h('span', { class: 'rec-time', 'aria-hidden': 'true', 'data-testid': `rec-time-${kind}` })
  const meter = h('span', { class: 'rec-meter', 'aria-hidden': 'true' }, h('span', { class: 'rec-meter-fill' }))
  const buttons = h('div', { class: 'rec-buttons' })
  const help = h('p', { class: 'rec-help', hidden: true, 'data-testid': `rec-help-${kind}` }, PERMISSION_HELP)
  // お手本の声: play this word / example with the AI voice or this saved recording.
  const slot = { wordId, kind }
  const voiceHint = h('p', { class: 'rec-voice-hint', 'data-testid': `voice-hint-${kind}` })
  const drawVoiceHint = () => {
    voiceHint.textContent = ownVoiceMissing(slot) ? '保存した録音がまだないので、AI の声で再生します。' : hasOwnVoice(slot) && (voiceOverride(slot) ?? voiceDefault()) === 'own' ? 'スピーカーのボタンで 自分の声が流れます（ゆっくりは AI の声）。' : ''
    voiceHint.hidden = !voiceHint.textContent
  }
  const voiceRow = h(
    'div',
    { class: 'rec-voice' },
    h('span', { class: 'rec-voice-label' }, 'お手本の声'),
    segmented(
      `${KIND_LABEL[kind]}のお手本の声`,
      [
        { value: 'ai', label: 'AI', testId: `voice-ai-${kind}` },
        { value: 'own', label: '自分の声', testId: `voice-own-${kind}` },
      ],
      voiceOverride(slot) ?? voiceDefault(),
      (v) => {
        setVoiceOverride(slot, v)
        drawVoiceHint()
      },
    ),
  )
  drawVoiceHint()
  const row = h(
    'div',
    { class: 'rec-row', 'data-kind': kind, 'data-testid': `rec-${kind}` },
    h('div', { class: 'rec-head' }, h('span', { class: 'rec-kind' }, KIND_LABEL[kind]), time),
    meter,
    status,
    buttons,
    help,
    voiceRow,
    voiceHint,
  )

  const send = (e: RecEvent) => {
    state = next(state, e)
    draw()
  }

  const btn = (label: string, icon: keyof typeof icons, tone: string, onclick: () => void, testId: string, aria?: string) =>
    h('button', { class: `rec-btn ${tone}`, 'data-testid': `${testId}-${kind}`, 'aria-label': aria ?? `${KIND_LABEL[kind]}を${label}`, onclick }, svg(icons[icon]), h('span', {}, label))

  function drawTime() {
    time.textContent = state === 'recording' ? `${clock(elapsed)} / ${clock(limit)}` : ''
    ;(meter.firstChild as HTMLElement).style.transform = `scaleX(${Math.min(1, elapsed / limit)})`
  }

  function draw() {
    row.dataset.state = state
    const ms = rec?.durationMs ?? remote?.durationMs ?? 0
    status.textContent =
      state === 'saved'
        ? `${rec?.driveFileId || remote ? 'Google ドライブに保存しました' : 'このiPhoneに保存しました'}（${clock(ms)}）`
        : state === 'recorded'
          ? `${STATUS_TEXT[state]}（${clock(ms)}）`
          : state === 'upload_failed' && failure === 'sign-in'
            ? 'Google のログインの期限が切れました。録音はこのiPhoneに残っています。'
            : STATUS_TEXT[state]
    meter.hidden = state !== 'recording'
    drawTime()
    help.hidden = state !== 'permission_denied'
    const b: HTMLElement[] = []
    const has = state === 'recorded' || state === 'saved' || state === 'upload_failed'
    if (state === 'recording') b.push(btn('止める', 'stop', 'red', stop, 'rec-stop', `${KIND_LABEL[kind]}の録音を止める`))
    else if (state === 'unsupported') {
      // No controls: the status says why.
    } else if (state === 'requesting_permission' || state === 'uploading') b.push(btn('録音する', 'mic', 'red', () => {}, 'rec-start'))
    else if (!has) b.push(btn('録音する', 'mic', 'red', start, 'rec-start'))
    if (has) {
      b.push(btn('聞く', 'play', 'blue', listen, 'rec-play', `自分の${KIND_LABEL[kind]}の録音を聞く`))
      if (state === 'recorded') b.push(btn('保存する', 'checkmark', 'green', save, 'rec-save'))
      if (state === 'upload_failed' && failure === 'sign-in')
        b.push(btn('もう一度ログイン', 'sync', 'green', () => void signIn().catch(() => {}), 'rec-sign-in', 'Google にもう一度ログイン'))
      else if (state === 'upload_failed') b.push(btn('もう一度保存', 'sync', 'green', save, 'rec-save'))
      b.push(btn('録り直す', 'mic', 'plain', start, 'rec-again', `${KIND_LABEL[kind]}をもう一度録音する`))
      b.push(btn('削除', 'trash', 'plain', remove, 'rec-delete', `${KIND_LABEL[kind]}の録音を削除`))
    }
    for (const el of b) if (state === 'requesting_permission' || state === 'uploading') el.setAttribute('disabled', '')
    buttons.replaceChildren(...b)
  }

  async function start() {
    stopPlayback()
    stopSpeech()
    send({ type: 'tap_record' })
    elapsed = 0
    try {
      session = await startRecording({
        limitMs: limit,
        onTick: (ms) => {
          elapsed = ms
          drawTime()
        },
        onDone: async (r) => {
          session = null
          if (!r || r.durationMs < MIN_DURATION_MS || r.blob.size < MIN_BYTES) {
            send({ type: 'stopped', durationMs: r?.durationMs ?? 0, bytes: r?.blob.size ?? 0 })
            return
          }
          if (rec?.driveFileId) previousRemoteId = rec.driveFileId
          if (remote) previousRemoteId = remote.driveFileId
          remote = undefined
          const draft = { wordId, kind, languageCode: 'zh-CN' as const, blob: r.blob, mimeType: r.mimeType, durationMs: r.durationMs, bytes: r.blob.size, createdAt: new Date().toISOString(), saved: false }
          // Kept on the device right away, so a reload or a failed save loses nothing.
          try {
            rec = await putRecording(draft)
          } catch {
            rec = { ...draft, key: `${wordId}|${kind}` } // storage full or blocked: still playable now
          }
          send({ type: 'stopped', durationMs: r.durationMs, bytes: r.blob.size })
        },
      })
      send({ type: 'permission_granted' })
    } catch (e) {
      const err = e as StartError
      if (err === 'denied') send({ type: 'permission_denied' })
      else if (err === 'unsupported') send({ type: 'unsupported' })
      else {
        send({ type: 'permission_granted' })
        send({ type: 'recorder_error' })
        status.textContent = err === 'no-mic' ? 'マイクが見つかりません。' : '録音を始められませんでした。もう一度ためしてね。'
      }
    }
  }

  function stop() {
    session?.stop()
  }

  async function listen() {
    if (!rec && remote) {
      // Saved from another device: download once, keep a copy here.
      const r = remote
      status.textContent = 'ダウンロードしています…'
      try {
        const blob = await downloadFromDrive(r)
        rec = await putRecording({ wordId, kind, languageCode: 'zh-CN', blob, mimeType: r.mimeType, durationMs: r.durationMs, bytes: blob.size, createdAt: r.createdAt, saved: true, driveFileId: r.driveFileId, owner: cloudAccount() ?? undefined })
        remote = undefined
        draw()
        void refreshOwnVoices().then(drawVoiceHint)
      } catch (e) {
        status.textContent = needsSignIn(e) ? 'Google のログインの期限が切れました。設定から「もう一度ログイン」してください。' : 'ダウンロードできませんでした。オフラインかもしれません。'
        return
      }
    }
    if (!rec) return
    const wasMine = playing?.dataset.key === rec.key
    stopPlayback()
    if (wasMine) return
    stopSpeech()
    const a = new Audio(URL.createObjectURL(rec.blob))
    a.dataset.key = rec.key
    // The label, not the icon (the first span holds the SVG: writing text there broke the button).
    const playBtn = buttons.querySelector<HTMLElement>(`[data-testid="rec-play-${kind}"] > span:last-child`)
    if (playBtn) playBtn.textContent = '止める'
    a.addEventListener('ended', () => {
      if (playBtn) playBtn.textContent = '聞く'
      if (playing === a) {
        URL.revokeObjectURL(a.src)
        playing = null
      }
    })
    playing = a
    void a.play().catch(() => {
      a.dispatchEvent(new Event('ended'))
      status.textContent = '準備できました。もう一度「聞く」を押してね。'
    })
  }

  async function save() {
    if (!rec) return
    send({ type: 'save' })
    failure = null
    try {
      const cloud = cloudAccount() ? await saveToDrive(rec.blob, { wordId, kind, languageCode: rec.languageCode, mimeType: rec.mimeType, durationMs: rec.durationMs, createdAt: rec.createdAt }, rec.driveFileId ?? previousRemoteId) : {}
      await markSaved(wordId, kind, cloud)
      rec = { ...rec, saved: true, ...cloud }
      previousRemoteId = undefined
      send({ type: 'save_ok' })
      void refreshOwnVoices().then(drawVoiceHint)
    } catch (e) {
      // The recording stays on this iPhone as a draft either way.
      failure = needsSignIn(e) ? 'sign-in' : 'other'
      send({ type: 'save_failed' })
    }
  }

  async function remove() {
    const inDrive = rec?.driveFileId ?? remote?.driveFileId ?? previousRemoteId
    if (!confirm(`${KIND_LABEL[kind]}の録音を削除しますか？${inDrive ? 'Google ドライブからも消えます。' : ''} もとに戻せません。`)) return
    stopPlayback()
    if (inDrive) {
      try {
        await deleteFromDrive(inDrive, wordId, kind)
      } catch (e) {
        status.textContent = needsSignIn(e) ? 'Google のログインの期限が切れました。もう一度ログインしてから削除してください。' : '削除できませんでした。オフラインかもしれません。'
        return
      }
    }
    await deleteRecording(wordId, kind)
    rec = undefined
    remote = undefined
    previousRemoteId = undefined
    send({ type: 'delete' })
    void refreshOwnVoices().then(drawVoiceHint)
  }

  draw()
  if (state !== 'unsupported')
    void (async () => {
      const account = cloudAccount()
      const local = await getRecording(wordId, kind)
      // A copy saved under another Google account stays hidden.
      rec = local && visibleTo(local.owner, account) ? local : undefined
      const inDrive = account ? (await remoteIndex()).get(`${wordId}|${kind}`) : undefined
      if (rec?.driveFileId && inDrive && inDrive.driveFileId !== rec.driveFileId) rec = undefined // replaced on another device
      if (!rec && inDrive) remote = inDrive
      // A draft over a Drive recording replaces it when saved.
      if (rec && !rec.driveFileId && inDrive) previousRemoteId = inDrive.driveFileId
      send({ type: 'load', hasRecording: !!rec || !!remote, saved: rec ? rec.saved : !!remote })
    })()
  return row
}

function recordNote(): HTMLElement {
  return h('p', { class: 'rec-note' }, cloudAccount()
      ? 'お手本を聞いてから、自分の声で言ってみよう。録音は練習用で、ボックスや成績には影響しません。「保存する」で あなたの Google ドライブ（このアプリ専用の見えないフォルダ）に保存され、ほかの端末でも聞けます。記録のバックアップファイルには入りません。'
      : 'お手本を聞いてから、自分の声で言ってみよう。録音は練習用で、ボックスや成績には影響しません。録音はこのiPhoneの中に保存されます（記録のバックアップファイルには入りません）。設定で Google にログインすると、ドライブに保存して ほかの端末でも聞けます。')
}

/** The expandable 発音れんしゅう section under the cards of a word. */
export function recordPanel(wordId: string, hasExample: boolean): HTMLElement {
  const bodyId = `rec-body-${wordId}`
  const body = h('div', { class: 'rec-body', id: bodyId, hidden: true }, recordRow(wordId, 'word'), hasExample ? recordRow(wordId, 'sentence') : '', recordNote())
  const toggle = h(
    'button',
    { class: 'rec-toggle', 'aria-expanded': 'false', 'aria-controls': bodyId, 'data-testid': 'rec-toggle' },
    svg(icons.mic),
    h('span', {}, '発音れんしゅう（自分の声を録音）'),
    h('span', { class: 'rec-chevron', 'aria-hidden': 'true' }, svg(icons.chevron)),
  )
  toggle.addEventListener('click', () => {
    const open = toggle.getAttribute('aria-expanded') !== 'true'
    toggle.setAttribute('aria-expanded', String(open))
    body.hidden = !open
  })
  return h('section', { class: 'paper rec-panel', 'data-testid': 'rec-panel' }, toggle, body)
}

export { stopPlayback as stopRecordingPlayback }

// ------------------------------------------------------------ entry points on the cards

let sheetOpen = false

/** The recorder for one word as a sheet over any screen (study card, 自動再生). */
export function openRecorder(wordId: string, hasExample: boolean, title: string, onClose?: () => void) {
  if (sheetOpen) return
  sheetOpen = true
  const returnFocus = document.activeElement as HTMLElement | null
  const heading = h('h2', { id: 'rec-sheet-title', class: 'rec-sheet-title', tabindex: '-1' }, `発音れんしゅう　${title}`)
  const done = h('button', { class: 'btn plain rec-sheet-done', 'data-testid': 'rec-sheet-done', onclick: () => close() }, '閉じる')
  const card = h(
    'div',
    { class: 'paper rec-sheet', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'rec-sheet-title', 'data-testid': 'rec-sheet' },
    h('div', { class: 'rec-sheet-head' }, heading, done),
    recordRow(wordId, 'word'),
    hasExample ? recordRow(wordId, 'sentence') : '',
    recordNote(),
  )
  const backdrop = h('div', { class: 'sheet-backdrop', onclick: () => close() })
  const layer = h('div', { class: 'sheet-layer rec-layer' }, backdrop, card)
  document.body.append(layer)
  const still = reducedMotion()
  backdrop.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 200, easing: 'ease-out' })
  if (still) card.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 180 })
  else spring(card.getBoundingClientRect().height || 480, 0, { damping: 1, response: 0.32, onUpdate: (y) => (card.style.transform = `translateY(${y}px)`) })
  heading.focus({ preventScroll: true })
  const onKey = (e: KeyboardEvent) => e.key === 'Escape' && close()
  document.addEventListener('keydown', onKey)
  const onLeave = () => close(true)
  window.addEventListener('hashchange', onLeave)

  function close(instant = false) {
    if (!sheetOpen) return
    sheetOpen = false
    // A recording in progress stops; what was recorded stays as a draft.
    stopActiveRecording()
    stopPlayback()
    document.removeEventListener('keydown', onKey)
    window.removeEventListener('hashchange', onLeave)
    const finish = () => {
      layer.remove()
      if (returnFocus?.isConnected) returnFocus.focus({ preventScroll: true })
      onClose?.()
    }
    if (instant) return finish()
    backdrop.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 180, easing: 'ease-in' })
    if (still) card.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 160 }).onfinish = finish
    else spring(0, card.getBoundingClientRect().height || 480, { damping: 1, response: 0.28, onUpdate: (y) => (card.style.transform = `translateY(${y}px)`), onComplete: finish })
  }
}

/** Small 「録音」 button for a card: opens the recorder for that word. */
export function recordButton(wordId: string, hasExample: boolean, title: string, label = '録音', testId = 'rec-open'): HTMLElement {
  return h(
    'button',
    {
      class: 'rec-open',
      'data-testid': testId,
      'aria-label': `${title}を録音する（発音れんしゅう）`,
      onclick: (e: Event) => {
        e.stopPropagation()
        openRecorder(wordId, hasExample, title)
      },
      // Taps on the button never start a card swipe.
      onpointerdown: (e: Event) => e.stopPropagation(),
    },
    svg(icons.mic),
    h('span', {}, label),
  )
}
