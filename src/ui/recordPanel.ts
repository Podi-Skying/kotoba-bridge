// 発音れんしゅう: record yourself saying the word and the example, listen
// back, record again, save or delete. A separate component from the
// standard audio (speech.ts): it never plays or replaces the app's clips,
// and never changes boxes.

import { canRecord, startRecording, type Session, type StartError } from '../recordings/recorder'
import { clock, limitFor, MIN_BYTES, MIN_DURATION_MS, next, STATUS_TEXT, type RecEvent, type RecordingKind, type RecState } from '../recordings/machine'
import { deleteRecording, getRecording, markSaved, putRecording, type UserRecording } from '../recordings/store'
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
  let session: Session | null = null
  let elapsed = 0

  const status = h('p', { class: 'rec-status', role: 'status', 'aria-live': 'polite', 'data-testid': `rec-status-${kind}` })
  const time = h('span', { class: 'rec-time', 'aria-hidden': 'true', 'data-testid': `rec-time-${kind}` })
  const meter = h('span', { class: 'rec-meter', 'aria-hidden': 'true' }, h('span', { class: 'rec-meter-fill' }))
  const buttons = h('div', { class: 'rec-buttons' })
  const help = h('p', { class: 'rec-help', hidden: true, 'data-testid': `rec-help-${kind}` }, PERMISSION_HELP)
  const row = h(
    'div',
    { class: 'rec-row', 'data-kind': kind, 'data-testid': `rec-${kind}` },
    h('div', { class: 'rec-head' }, h('span', { class: 'rec-kind' }, KIND_LABEL[kind]), time),
    meter,
    status,
    buttons,
    help,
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
    status.textContent = state === 'recorded' || state === 'saved' ? `${STATUS_TEXT[state]}（${clock(rec?.durationMs ?? 0)}）` : STATUS_TEXT[state]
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
      if (state === 'upload_failed') b.push(btn('もう一度保存', 'sync', 'green', save, 'rec-save'))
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

  function listen() {
    if (!rec) return
    const wasMine = playing?.dataset.key === rec.key
    stopPlayback()
    if (wasMine) return
    stopSpeech()
    const a = new Audio(URL.createObjectURL(rec.blob))
    a.dataset.key = rec.key
    const playBtn = buttons.querySelector<HTMLElement>(`[data-testid="rec-play-${kind}"] span`)
    if (playBtn) playBtn.textContent = '止める'
    a.addEventListener('ended', () => {
      if (playBtn) playBtn.textContent = '聞く'
      if (playing === a) {
        URL.revokeObjectURL(a.src)
        playing = null
      }
    })
    playing = a
    void a.play().catch(() => a.dispatchEvent(new Event('ended')))
  }

  async function save() {
    send({ type: 'save' })
    try {
      // Phase 1: saved on this iPhone. Phase 2 uploads to the learner's Google Drive here.
      await markSaved(wordId, kind)
      if (rec) rec.saved = true
      send({ type: 'save_ok' })
    } catch {
      send({ type: 'save_failed' })
    }
  }

  async function remove() {
    if (!confirm(`${KIND_LABEL[kind]}の録音を削除しますか？ もとに戻せません。`)) return
    stopPlayback()
    await deleteRecording(wordId, kind)
    rec = undefined
    send({ type: 'delete' })
  }

  draw()
  if (state !== 'unsupported')
    void getRecording(wordId, kind).then((r) => {
      rec = r
      send({ type: 'load', hasRecording: !!r, saved: !!r?.saved })
    })
  return row
}

/** The expandable 発音れんしゅう section under the cards of a word. */
export function recordPanel(wordId: string, hasExample: boolean): HTMLElement {
  const bodyId = `rec-body-${wordId}`
  const body = h(
    'div',
    { class: 'rec-body', id: bodyId, hidden: true },
    recordRow(wordId, 'word'),
    hasExample ? recordRow(wordId, 'sentence') : '',
    h('p', { class: 'rec-note' }, 'お手本を聞いてから、自分の声で言ってみよう。録音は練習用で、ボックスや成績には影響しません。録音はこのiPhoneの中に保存されます（記録のバックアップファイルには入りません）。'),
  )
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
