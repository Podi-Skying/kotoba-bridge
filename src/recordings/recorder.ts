// Microphone recording with MediaRecorder. One recording at a time in the
// whole app; leaving the page or the app going to the background stops it
// (what was recorded so far is kept as a draft by its owner).

import { pickMimeType } from './machine'

export interface RecordingResult {
  blob: Blob
  mimeType: string
  durationMs: number
}

export type StartError = 'unsupported' | 'denied' | 'no-mic' | 'busy' | 'failed'

/** How a recording ended, besides its sound. */
export interface RecordingInfo {
  /**
   * Another app held the microphone (a FaceTime or phone call): the track
   * was muted or ended, or every sample was digital silence. Quiet speech
   * is never this: a real microphone always has some noise.
   */
  micBusy: boolean
}

/** Below this peak (out of 1.0) the input is digital silence, not a quiet voice. */
export const SILENCE_PEAK = 0.0005

/** From the analyser's samples: was any sound there at all? Pure, for tests. */
export function isDigitalSilence(maxPeak: number, measured: boolean): boolean {
  return measured && maxPeak < SILENCE_PEAK
}

export function canRecord(): boolean {
  return typeof navigator !== 'undefined' && !!navigator.mediaDevices?.getUserMedia && typeof MediaRecorder !== 'undefined'
}

interface Active {
  stop: () => void
}
let active: Active | null = null

/** True while the microphone is recording. */
export function isRecording() {
  return active !== null
}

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

type AudioContextCtor = typeof AudioContext

/**
 * Asks for the microphone and starts recording. Calls onDone once with the
 * recording when stopped (by the learner, the time limit, or leaving), or
 * with null if nothing usable came out. onLevel gets the input level
 * (0..1) ten times a second, for the meter.
 *
 * Call it straight from the tap: the AudioContext for the meter is made
 * before the first await, while iOS still counts it as the user's gesture.
 */
export async function startRecording(opts: {
  limitMs: number
  onTick: (elapsedMs: number) => void
  onLevel?: (level: number) => void
  onDone: (r: RecordingResult | null, info: RecordingInfo) => void
}): Promise<Session> {
  if (!canRecord()) throw 'unsupported' as StartError
  stopActiveRecording()
  const Ctor = (globalThis as unknown as { AudioContext?: AudioContextCtor; webkitAudioContext?: AudioContextCtor }).AudioContext ?? (globalThis as unknown as { webkitAudioContext?: AudioContextCtor }).webkitAudioContext
  let ctx: AudioContext | null = null
  try {
    ctx = Ctor ? new Ctor() : null
    void ctx?.resume().catch(() => {})
  } catch {
    ctx = null
  }
  let stream: MediaStream
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } })
  } catch (e) {
    void ctx?.close().catch(() => {})
    const name = (e as DOMException)?.name
    // NotReadableError: the hardware is in use (iOS during a call).
    throw (name === 'NotAllowedError' || name === 'SecurityError' ? 'denied' : name === 'NotFoundError' ? 'no-mic' : name === 'NotReadableError' || name === 'AbortError' ? 'busy' : 'failed') as StartError
  }
  const track = stream.getAudioTracks?.()[0] ?? stream.getTracks()[0]
  let mutedSeen = !!track && (track.muted === true || track.readyState === 'ended')
  const mimeType = pickMimeType((t) => MediaRecorder.isTypeSupported(t))
  let rec: MediaRecorder
  try {
    rec = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream)
  } catch {
    stream.getTracks().forEach((t) => t.stop())
    void ctx?.close().catch(() => {})
    throw 'failed' as StartError
  }

  // Level meter: the loudest sample since the last tick.
  let analyser: AnalyserNode | null = null
  let samples: Float32Array<ArrayBuffer> | null = null
  try {
    if (ctx) {
      analyser = ctx.createAnalyser()
      analyser.fftSize = 1024
      ctx.createMediaStreamSource(stream).connect(analyser)
      samples = new Float32Array(analyser.fftSize)
    }
  } catch {
    analyser = null
  }
  let maxPeak = 0
  let measured = false
  const sampleLevel = () => {
    if (!analyser || !samples || ctx?.state !== 'running') return
    analyser.getFloatTimeDomainData(samples)
    let peak = 0
    for (const v of samples) peak = Math.max(peak, Math.abs(v))
    measured = true
    maxPeak = Math.max(maxPeak, peak)
    opts.onLevel?.(Math.min(1, Math.sqrt(peak) * 1.4))
  }

  const chunks: Blob[] = []
  const started = performance.now()
  let finished = false
  let timer = 0
  let limit = 0
  const onMute = () => (mutedSeen = true)
  const onEnded = () => {
    mutedSeen = true
    session.stop()
  }
  track?.addEventListener?.('mute', onMute)
  track?.addEventListener?.('ended', onEnded)
  const release = () => {
    clearInterval(timer)
    clearTimeout(limit)
    track?.removeEventListener?.('mute', onMute)
    track?.removeEventListener?.('ended', onEnded)
    stream.getTracks().forEach((t) => t.stop())
    void ctx?.close().catch(() => {})
    if (active === session) active = null
  }
  // A mute alone is not enough when real sound was measured (iOS can mute
  // for a moment while it switches the audio route).
  const info = (): RecordingInfo => ({ micBusy: isDigitalSilence(maxPeak, measured) || (mutedSeen && !(measured && maxPeak >= SILENCE_PEAK)) })
  rec.ondataavailable = (e) => {
    if (e.data && e.data.size) chunks.push(e.data)
  }
  rec.onstop = () => {
    if (finished) return
    finished = true
    const durationMs = Math.round(performance.now() - started)
    const i = info()
    release()
    // Store the format the browser really produced.
    const type = chunks[0]?.type || rec.mimeType || mimeType || 'audio/mp4'
    const blob = new Blob(chunks, { type })
    opts.onDone(blob.size ? { blob, mimeType: type, durationMs } : null, i)
  }
  rec.onerror = () => {
    if (finished) return
    finished = true
    const i = info()
    release()
    opts.onDone(null, i)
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
  timer = window.setInterval(() => {
    sampleLevel()
    opts.onTick(Math.min(performance.now() - started, opts.limitMs))
  }, 100)
  limit = window.setTimeout(() => session.stop(), opts.limitMs)
  return session
}
