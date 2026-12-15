// Reads Chinese aloud. A pre-made clip (natural TTS or a human recording)
// is played when one exists; otherwise the device's own voice is used.
// If neither works, it stays silent.

import {
  EMPTY_MANIFEST,
  parseManifest,
  rankVoices,
  resolveClip,
  type AudioManifest,
} from '../core/audio'
import { ownVoiceUrl } from '../recordings/voice'

let preferredURI = ''
let manifest: AudioManifest = EMPTY_MANIFEST
// One shared element: on iPhone, once a tap has played it, later plays
// (autoplay after moving to the next card) are allowed too.
let player: HTMLAudioElement | null = null
let playToken = 0

export function setPreferredVoice(uri: string) {
  preferredURI = uri
}

/** Loads public/audio/manifest.json (precached by the service worker). */
export async function loadAudioManifest() {
  try {
    const res = await fetch(`${import.meta.env.BASE_URL}audio/manifest.json`)
    if (res.ok) manifest = parseManifest(await res.json())
  } catch {
    // Offline before first cache, or no manifest: use the device voice.
  }
}

/** URL of a pre-made clip, or null when there is none. */
export function clipUrl(id: string, slow = false): string | null {
  return resolveClip(manifest, id, slow, import.meta.env.BASE_URL)
}

export function clipCount(): number {
  return Object.keys(manifest.clips).length
}

function synth(): SpeechSynthesis | null {
  return typeof window !== 'undefined' && 'speechSynthesis' in window ? window.speechSynthesis : null
}

/** Chinese voices on this device, best first (Premium, Enhanced, normal). */
export function chineseVoices(): SpeechSynthesisVoice[] {
  const s = synth()
  return s ? rankVoices(s.getVoices()) : []
}

/** Calls back once the voice list is ready (it loads asynchronously). */
export function onVoicesReady(cb: () => void) {
  const s = synth()
  if (!s) return
  if (s.getVoices().length) cb()
  s.addEventListener?.('voiceschanged', cb, { once: true })
}

function japaneseVoice(): SpeechSynthesisVoice | undefined {
  const s = synth()
  return s?.getVoices().find((v) => v.lang.replace('_', '-').toLowerCase().startsWith('ja'))
}

/** Device voice; resolves when the utterance ends (at once if there is no voice). */
function speakWithDevice(text: string, slow: boolean, lang: 'zh' | 'ja' = 'zh'): Promise<void> {
  const s = synth()
  if (!s) return Promise.resolve()
  const voices = chineseVoices()
  const voice = lang === 'ja' ? japaneseVoice() : (voices.find((v) => v.voiceURI === preferredURI) ?? voices[0])
  if (!voice) return Promise.resolve()
  return new Promise((resolve) => {
    try {
      s.cancel()
      const u = new SpeechSynthesisUtterance(text)
      u.voice = voice
      u.lang = voice.lang
      u.rate = lang === 'ja' ? 1 : slow ? 0.55 : 0.85
      u.onend = () => resolve()
      u.onerror = () => resolve()
      s.speak(u)
    } catch {
      resolve() // Silent fallback.
    }
  })
}

// The sound playing now, so a newer one (or stopSpeech) can end it.
let finishCurrent: (() => void) | null = null

function stop() {
  player?.pause()
  synth()?.cancel()
  finishCurrent?.()
  finishCurrent = null
}

/** Stops whatever is being read aloud. */
export function stopSpeech() {
  playToken++
  stop()
}

export interface SpeakOptions {
  /** Clip id from core/audio (wordClipId, exampleClipId ...). */
  id?: string
  slow?: boolean
}

export function speak(text: string, opts: SpeakOptions = {}) {
  void playSpeech(text, opts)
}

/**
 * Reads text aloud and resolves when it has finished, failed or been
 * stopped (by stopSpeech or a newer sound). Never rejects.
 */
export function playSpeech(text: string, opts: SpeakOptions & { lang?: 'zh' | 'ja' } = {}): Promise<void> {
  const slow = opts.slow ?? false
  const lang = opts.lang ?? 'zh'
  stop()
  const token = ++playToken
  // The learner's own recording when they chose it (お手本の声), else the AI clip.
  const url = opts.id ? (ownVoiceUrl(opts.id, slow) ?? resolveClip(manifest, opts.id, slow, import.meta.env.BASE_URL)) : null
  return new Promise<void>((resolve) => {
    let done = false
    const finish = () => {
      if (done) return
      done = true
      clearTimeout(guard)
      if (finishCurrent === finish) finishCurrent = null
      resolve()
    }
    finishCurrent = finish
    // Never hang on a sound that neither ends nor fails.
    const guard = setTimeout(finish, 20_000)
    const device = () => {
      if (token === playToken) void speakWithDevice(text, slow, lang).then(finish)
      else finish()
    }
    if (!url) return device()
    player ??= new Audio()
    const p = player
    p.src = url
    p.dataset.clip = url
    p.onended = () => token === playToken && finish()
    p.onerror = () => token === playToken && device()
    // If the file is missing or playback is blocked, use the device voice.
    p.play().catch(device)
  })
}
