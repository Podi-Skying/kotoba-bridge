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

function speakWithDevice(text: string, slow: boolean) {
  const s = synth()
  if (!s) return
  const voices = chineseVoices()
  const voice = voices.find((v) => v.voiceURI === preferredURI) ?? voices[0]
  if (!voice) return
  try {
    s.cancel()
    const u = new SpeechSynthesisUtterance(text)
    u.voice = voice
    u.lang = voice.lang
    u.rate = slow ? 0.55 : 0.85
    s.speak(u)
  } catch {
    // Silent fallback.
  }
}

function stop() {
  player?.pause()
  synth()?.cancel()
}

export interface SpeakOptions {
  /** Clip id from core/audio (wordClipId, exampleClipId ...). */
  id?: string
  slow?: boolean
}

export function speak(text: string, opts: SpeakOptions = {}) {
  const slow = opts.slow ?? false
  stop()
  const url = opts.id ? resolveClip(manifest, opts.id, slow, import.meta.env.BASE_URL) : null
  if (!url) {
    speakWithDevice(text, slow)
    return
  }
  player ??= new Audio()
  const token = ++playToken
  player.src = url
  player.dataset.clip = url
  // If the file is missing or playback is blocked, use the device voice.
  player.play().catch(() => {
    if (token === playToken) speakWithDevice(text, slow)
  })
}
