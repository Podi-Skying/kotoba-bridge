// Pronunciation practice: the learner records herself saying the word or
// the example sentence, listens back, records again, and saves it.
// This is the state machine of one recording slot. It never grades the
// recording and never changes a Leitner box.

export type RecordingKind = 'word' | 'sentence'

export type RecState =
  | 'idle' // nothing recorded yet
  | 'unsupported' // this browser cannot record
  | 'requesting_permission' // waiting for the microphone prompt
  | 'permission_denied'
  | 'recording'
  | 'empty_recording' // stopped, but there was no sound data
  | 'mic_busy' // another app (a call) holds the microphone: silence only
  | 'recorded' // a draft (kept on the device), not saved yet
  | 'uploading' // saving (phase 2: to the learner's Google Drive)
  | 'saved'
  | 'upload_failed'

/** Longest recording per kind; never more than 60 s. */
export const LIMIT_MS: Record<RecordingKind, number> = { word: 15_000, sentence: 30_000 }
export const HARD_LIMIT_MS = 60_000
export const limitFor = (kind: RecordingKind) => Math.min(LIMIT_MS[kind], HARD_LIMIT_MS)

/** Shorter or smaller than this is "no sound recorded". */
export const MIN_DURATION_MS = 300
export const MIN_BYTES = 500

export type RecEvent =
  | { type: 'unsupported' }
  | { type: 'load'; hasRecording: boolean; saved: boolean }
  | { type: 'tap_record' }
  | { type: 'permission_granted' }
  | { type: 'permission_denied' }
  | { type: 'stopped'; durationMs: number; bytes: number }
  | { type: 'recorder_error' }
  | { type: 'mic_busy' }
  | { type: 'save' }
  | { type: 'save_ok' }
  | { type: 'save_failed' }
  | { type: 'delete' }

/** The next state. Events that do not fit the current state leave it unchanged. */
export function next(state: RecState, e: RecEvent): RecState {
  if (e.type === 'unsupported') return 'unsupported'
  if (state === 'unsupported') return state
  switch (e.type) {
    case 'load':
      return state === 'idle' ? (e.hasRecording ? (e.saved ? 'saved' : 'recorded') : 'idle') : state
    case 'tap_record':
      // Recording again replaces the draft only when the new one is kept.
      return ['idle', 'recorded', 'saved', 'empty_recording', 'mic_busy', 'permission_denied', 'upload_failed'].includes(state) ? 'requesting_permission' : state
    case 'permission_granted':
      return state === 'requesting_permission' ? 'recording' : state
    case 'permission_denied':
      return state === 'requesting_permission' ? 'permission_denied' : state
    case 'stopped':
      if (state !== 'recording') return state
      return e.durationMs < MIN_DURATION_MS || e.bytes < MIN_BYTES ? 'empty_recording' : 'recorded'
    case 'recorder_error':
      return state === 'recording' || state === 'requesting_permission' ? 'empty_recording' : state
    case 'mic_busy':
      return state === 'recording' || state === 'requesting_permission' ? 'mic_busy' : state
    case 'save':
      return state === 'recorded' || state === 'upload_failed' ? 'uploading' : state
    case 'save_ok':
      return state === 'uploading' ? 'saved' : state
    case 'save_failed':
      return state === 'uploading' ? 'upload_failed' : state
    case 'delete':
      return ['recorded', 'saved', 'upload_failed', 'empty_recording', 'mic_busy'].includes(state) ? 'idle' : state
  }
}

/** Formats preferred for recording, best first. iPhone Safari records audio/mp4. */
export const MIME_CANDIDATES = ['audio/mp4', 'audio/webm;codecs=opus', 'audio/webm', 'audio/ogg;codecs=opus', 'audio/ogg']

export function pickMimeType(isSupported: (t: string) => boolean): string | undefined {
  return MIME_CANDIDATES.find((t) => {
    try {
      return isSupported(t)
    } catch {
      return false
    }
  })
}

/** "0:07" */
export function clock(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000))
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

/** Japanese status line for each state (そら's gentle tone). */
export const STATUS_TEXT: Record<RecState, string> = {
  idle: 'まだ録音していません',
  unsupported: 'このブラウザでは録音できません。iPhoneのSafariで開いてください。',
  requesting_permission: 'マイクの使用を確認しています…',
  permission_denied: 'マイクが使えません。下の方法で許可してください。',
  recording: '録音中…',
  empty_recording: '音が録れていませんでした。もう一度ためしてね。',
  mic_busy: 'ほかのアプリ（通話など）がマイクを使っています。通話が終わってからもう一度ためしてね。',
  recorded: '録音しました（まだ保存していません）',
  uploading: '保存しています…',
  saved: '保存しました',
  upload_failed: '保存できませんでした。録音はこのiPhoneに残っています。',
}
