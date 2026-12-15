// 発音れんしゅう, right on the card: record yourself saying the word or the
// example, listen back (A/B with the model voice), record again, save or
// delete. No sheet and no separate page: the 録音 button turns into the
// recorder in place, and back into one calm row of controls.
//
// A separate component from the standard audio (speech.ts): it never
// changes or removes the app's clips and never changes boxes.

import { canRecord, startRecording, type Session, type StartError } from '../recordings/recorder'
import { reducedMotion } from './motion'
import { clock, limitFor, MIN_BYTES, MIN_DURATION_MS, next, STATUS_TEXT, type RecEvent, type RecordingKind, type RecState } from '../recordings/machine'
import { deleteRecording, getRecording, markSaved, putRecording, type UserRecording } from '../recordings/store'
import { cloudAccount, deleteFromDrive, downloadFromDrive, needsSignIn, remoteIndex, saveToDrive } from '../recordings/cloud'
import { visibleTo, type RemoteRecording } from '../recordings/remote'
import { signIn } from '../sync/sync'
import { refreshOwnVoices } from '../recordings/voice'
import { stopSpeech } from './speech'
import { h, icons, svg } from './dom'
import { showToast } from './sheet'

const KIND_LABEL: Record<RecordingKind, string> = { word: '単語', sentence: '例文' }

export const PERMISSION_HELP =
  'マイクを許可するには：iPhoneの「設定」→「アプリ」→「Safari」→「マイク」を「確認」か「許可」にして、このページをもう一度開いてください。ホーム画面のアプリでも同じ設定です。'

export const UNDO_MS = 5000

let playing: HTMLAudioElement | null = null
function stopPlayback() {
  if (playing) {
    playing.pause()
    URL.revokeObjectURL(playing.src)
    playing.dispatchEvent(new Event('ended'))
    playing = null
  }
}

/**
 * The recorder for one slot (the word or the example of one card), as one
 * row of controls. `onChange` is told when a recording is saved or deleted.
 */
export function inlineRecorder(wordId: string, kind: RecordingKind, onChange?: () => void, named = false): HTMLElement {
  const limit = limitFor(kind)
  const what = KIND_LABEL[kind]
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
  let note = ''
  let lastKey = ''

  const status = h('p', { class: 'rec-status', role: 'status', 'aria-live': 'polite', 'data-testid': `rec-status-${kind}` })
  const controls = h('div', { class: 'rec-controls' })
  const help = h('p', { class: 'rec-help', hidden: true, 'data-testid': `rec-help-${kind}` }, PERMISSION_HELP)
  const row = h('div', { class: 'rec-inline', 'data-kind': kind, 'data-testid': `rec-${kind}` }, named ? h('span', { class: 'rec-tag' }, what) : '', controls, status, help)
  // Pointer-downs on the recorder never start a card swipe.
  row.addEventListener('pointerdown', (e) => e.stopPropagation())

  // The live pill: red dot, level meter, time, stop.
  const level = h('span', { class: 'rec-level-fill' })
  const time = h('span', { class: 'rec-time', 'data-testid': `rec-time-${kind}` })
  const live = () =>
    h(
      'div',
      { class: 'rec-live', 'data-testid': `rec-live-${kind}` },
      h('span', { class: 'rec-dot', 'aria-hidden': 'true' }),
      h('span', { class: 'rec-level', 'aria-hidden': 'true' }, level),
      time,
      btn('止める', 'stop', 'red', stop, 'rec-stop', `${what}の録音を止める`),
    )

  const send = (e: RecEvent) => {
    state = next(state, e)
    draw()
  }

  function btn(label: string, icon: keyof typeof icons, tone: string, onclick: () => void, testId: string, aria?: string, iconOnly = false) {
    return h(
      'button',
      { class: `rec-btn ${tone} ${iconOnly ? 'icon-only' : ''}`, 'data-testid': `${testId}-${kind}`, 'aria-label': aria ?? `${what}を${label}`, onclick: (e: Event) => (e.stopPropagation(), onclick()) },
      svg(icons[icon]),
      iconOnly ? '' : h('span', {}, label),
    )
  }

  function drawTime() {
    time.textContent = `${clock(elapsed)} / ${clock(limit)}`
  }

  function draw() {
    row.dataset.state = state
    const ms = rec?.durationMs ?? remote?.durationMs ?? 0
    const has = state === 'recorded' || state === 'saved' || state === 'upload_failed' || state === 'uploading'
    const busy = state === 'requesting_permission' || state === 'uploading'
    const b: HTMLElement[] = []
    if (state === 'recording') {
      drawTime()
      b.push(live())
    } else if (state === 'unsupported') {
      // No controls: the status says why.
    } else if (!has) {
      const again = state === 'empty_recording' || state === 'mic_busy' || state === 'permission_denied'
      b.push(btn(again ? 'もう一度' : '録音', 'mic', 'redtint', start, 'rec-start', `${what}を録音する`))
    } else {
      b.push(btn(state === 'saved' ? '自分の声' : '自分', 'play', 'blue', listen, 'rec-play', `自分の${what}の録音を聞く（${clock(ms)}）`))
      if (state === 'recorded' || state === 'uploading') b.push(btn('保存', 'checkmark', 'green', save, 'rec-save', `${what}の録音を保存する`))
      if (state === 'upload_failed' && failure === 'sign-in') b.push(btn('ログイン', 'sync', 'green', () => void signIn().catch(() => {}), 'rec-sign-in', 'Google にもう一度ログイン'))
      else if (state === 'upload_failed') b.push(btn('もう一度保存', 'sync', 'green', save, 'rec-save', `${what}の録音をもう一度保存する`))
      b.push(btn('録り直す', 'mic', 'plain', start, 'rec-again', `${what}をもう一度録音する`, true))
      b.push(btn('削除', 'close', 'plain', remove, 'rec-delete', `${what}の録音を削除`, true))
    }
    if (busy) for (const el of b) el.setAttribute('disabled', '')
    const key = `${state === 'recording' ? 'live' : has ? 'has' : 'start'}`
    controls.replaceChildren(...b)
    // The button turns into the recorder (and back) with a short spring-like pop.
    if (key !== lastKey && lastKey && !reducedMotion()) {
      for (const el of b) el.animate([{ opacity: 0, transform: 'scale(0.92)' }, { opacity: 1, transform: 'scale(1)' }], { duration: 240, easing: 'cubic-bezier(.2,.9,.3,1.05)' })
    }
    lastKey = key

    note =
      state === 'recorded'
        ? 'まだ保存していません'
        : state === 'uploading'
          ? '保存しています…'
          : state === 'upload_failed' && failure === 'sign-in'
            ? 'Google のログインの期限が切れました。録音はこのiPhoneに残っています。'
            : ['empty_recording', 'mic_busy', 'permission_denied', 'unsupported', 'upload_failed'].includes(state)
              ? STATUS_TEXT[state]
              : note && state === 'saved'
                ? note
                : ''
    status.textContent = note
    status.hidden = !note
    if (note) status.classList.remove('visually-hidden')
    help.hidden = state !== 'permission_denied'
  }

  async function start() {
    stopPlayback()
    stopSpeech()
    note = ''
    send({ type: 'tap_record' })
    elapsed = 0
    try {
      // Straight from the tap (no await before it): iOS lets the meter start.
      session = await startRecording({
        limitMs: limit,
        onTick: (ms) => {
          elapsed = ms
          drawTime()
        },
        onLevel: (v) => (level.style.transform = `scaleX(${Math.max(0.04, v)})`),
        onDone: async (r, info) => {
          session = null
          const empty = !r || r.durationMs < MIN_DURATION_MS || r.blob.size < MIN_BYTES
          if (info.micBusy) {
            send({ type: 'mic_busy' })
            return
          }
          if (empty) {
            send({ type: 'stopped', durationMs: r?.durationMs ?? 0, bytes: r?.blob.size ?? 0 })
            return
          }
          if (rec?.driveFileId) previousRemoteId = rec.driveFileId
          if (remote) previousRemoteId = remote.driveFileId
          remote = undefined
          const draft = { wordId, kind, languageCode: 'zh-CN' as const, blob: r!.blob, mimeType: r!.mimeType, durationMs: r!.durationMs, bytes: r!.blob.size, createdAt: new Date().toISOString(), saved: false }
          // Kept on the device right away, so a reload or a failed save loses nothing.
          try {
            rec = await putRecording(draft)
          } catch {
            rec = { ...draft, key: `${wordId}|${kind}` } // storage full or blocked: still playable now
          }
          send({ type: 'stopped', durationMs: r!.durationMs, bytes: r!.blob.size })
        },
      })
      send({ type: 'permission_granted' })
    } catch (e) {
      const err = e as StartError
      if (err === 'denied') send({ type: 'permission_denied' })
      else if (err === 'unsupported') send({ type: 'unsupported' })
      else if (err === 'busy') send({ type: 'mic_busy' })
      else {
        send({ type: 'recorder_error' })
        status.textContent = err === 'no-mic' ? 'マイクが見つかりません。' : '録音を始められませんでした。もう一度ためしてね。'
        status.hidden = false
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
      status.hidden = false
      try {
        const blob = await downloadFromDrive(r)
        rec = await putRecording({ wordId, kind, languageCode: 'zh-CN', blob, mimeType: r.mimeType, durationMs: r.durationMs, bytes: blob.size, createdAt: r.createdAt, saved: true, driveFileId: r.driveFileId, owner: cloudAccount() ?? undefined })
        remote = undefined
        draw()
        void refreshOwnVoices()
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
    const playBtn = controls.querySelector<HTMLElement>(`[data-testid="rec-play-${kind}"]`)
    playBtn?.classList.add('playing')
    a.addEventListener('ended', () => {
      playBtn?.classList.remove('playing')
      if (playing === a) {
        URL.revokeObjectURL(a.src)
        playing = null
      }
    })
    playing = a
    void a.play().catch(() => {
      a.dispatchEvent(new Event('ended'))
      status.textContent = '準備できました。もう一度押してね。'
      status.hidden = false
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
      note = ''
      status.textContent = ''
      send({ type: 'save_ok' })
      // Screen readers hear it; the row itself says enough.
      status.textContent = rec.driveFileId ? 'Google ドライブに保存しました' : 'このiPhoneに保存しました'
      status.classList.add('visually-hidden')
      status.hidden = false
      void refreshOwnVoices().then(() => onChange?.())
    } catch (e) {
      // The recording stays on this iPhone as a draft either way.
      failure = needsSignIn(e) ? 'sign-in' : 'other'
      send({ type: 'save_failed' })
    }
  }

  /** Deletes with 5 seconds to undo (Drive too, once the time is up). */
  function remove() {
    stopPlayback()
    const kept = { rec, remote, previousRemoteId, state }
    rec = undefined
    remote = undefined
    previousRemoteId = undefined
    status.classList.remove('visually-hidden')
    send({ type: 'delete' })
    let undone = false
    const commit = setTimeout(async () => {
      if (undone) return
      const inDrive = kept.rec?.driveFileId ?? kept.remote?.driveFileId ?? kept.previousRemoteId
      try {
        if (inDrive) await deleteFromDrive(inDrive, wordId, kind)
        await deleteRecording(wordId, kind)
        void refreshOwnVoices().then(() => onChange?.())
      } catch (e) {
        // Could not delete from Drive: keep it, and say so.
        restore()
        status.textContent = needsSignIn(e) ? 'Google のログインの期限が切れました。もう一度ログインしてから削除してください。' : '削除できませんでした。オフラインかもしれません。'
        status.hidden = false
      }
    }, UNDO_MS)
    const restore = () => {
      rec = kept.rec
      remote = kept.remote
      previousRemoteId = kept.previousRemoteId
      state = kept.state === 'uploading' ? 'recorded' : kept.state
      draw()
    }
    showToast(`${what}の録音を削除しました。`, {
      label: '元に戻す',
      run: () => {
        undone = true
        clearTimeout(commit)
        if (row.isConnected) restore()
      },
    }, UNDO_MS)
  }

  draw()
  if (state !== 'unsupported')
    void (async () => {
      const account = cloudAccount()
      const local = await getRecording(wordId, kind).catch(() => undefined)
      // A copy saved under another Google account stays hidden.
      rec = local && visibleTo(local.owner, account) ? local : undefined
      const inDrive = account ? (await remoteIndex().catch(() => new Map<string, RemoteRecording>())).get(`${wordId}|${kind}`) : undefined
      if (rec?.driveFileId && inDrive && inDrive.driveFileId !== rec.driveFileId) rec = undefined // replaced on another device
      if (!rec && inDrive) remote = inDrive
      // A draft over a Drive recording replaces it when saved.
      if (rec && !rec.driveFileId && inDrive) previousRemoteId = inDrive.driveFileId
      lastKey = ''
      send({ type: 'load', hasRecording: !!rec || !!remote, saved: rec ? rec.saved : !!remote })
    })()
  return row
}

export { stopPlayback as stopRecordingPlayback }
