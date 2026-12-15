// Microphone recording with MediaRecorder. One recording at a time in the
// whole app; leaving the page or the app going to the background stops it
// (what was recorded so far is kept as a draft by its owner).

import { pickMimeType } from './machine'

export interface RecordingResult {
  blob: Blob
  mimeType: string
  durationMs: number
}

export type StartError = 'unsupported' | 'denied' | 'no-mic' | 'failed'

export function canRecord(): boolean {
  return typeof navigator !== 'undefined' && !!navigator.mediaDevices?.getUserMedia && typeof MediaRecorder !== 'undefined'
}

interface Active {
  stop: () => void
}
let active: Active | null = null

/** Stops whatever is recording (page change, app in background). */
export function stopActiveRecording() {
  active?.stop()
}

if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') stopActiveRecording()
  })
}

export interface Session {
  /** Stops now; `onDone` receives the result. */
  stop(): void
}

/**
 * Asks for the microphone and starts recording. Calls onDone once with the
 * recording when stopped (by the learner, the time limit, or leaving), or
 * with null if nothing usable came out.
 */
export async function startRecording(opts: {
  limitMs: number
  onTick: (elapsedMs: number) => void
  onDone: (r: RecordingResult | null) => void
}): Promise<Session> {
  if (!canRecord()) throw 'unsupported' as StartError
  stopActiveRecording()
  let stream: MediaStream
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } })
  } catch (e) {
    const name = (e as DOMException)?.name
    throw (name === 'NotAllowedError' || name === 'SecurityError' ? 'denied' : name === 'NotFoundError' ? 'no-mic' : 'failed') as StartError
  }
  const mimeType = pickMimeType((t) => MediaRecorder.isTypeSupported(t))
  let rec: MediaRecorder
  try {
    rec = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream)
  } catch {
    stream.getTracks().forEach((t) => t.stop())
    throw 'failed' as StartError
  }
  const chunks: Blob[] = []
  const started = performance.now()
  let finished = false
  let timer = 0
  let limit = 0
  const release = () => {
    clearInterval(timer)
    clearTimeout(limit)
    stream.getTracks().forEach((t) => t.stop())
    if (active === session) active = null
  }
  rec.ondataavailable = (e) => {
    if (e.data && e.data.size) chunks.push(e.data)
  }
  rec.onstop = () => {
    if (finished) return
    finished = true
    const durationMs = Math.round(performance.now() - started)
    release()
    // Store the format the browser really produced.
    const type = chunks[0]?.type || rec.mimeType || mimeType || 'audio/mp4'
    const blob = new Blob(chunks, { type })
    opts.onDone(blob.size ? { blob, mimeType: type, durationMs } : null)
  }
  rec.onerror = () => {
    if (finished) return
    finished = true
    release()
    opts.onDone(null)
  }
  const session: Session & Active = {
    stop() {
      if (rec.state !== 'inactive') {
        try {
          rec.requestData()
        } catch {
          // Not needed everywhere.
        }
        rec.stop()
      }
    },
  }
  active = session
  rec.start(250)
  timer = window.setInterval(() => opts.onTick(Math.min(performance.now() - started, opts.limitMs)), 200)
  limit = window.setTimeout(() => session.stop(), opts.limitMs)
  return session
}
