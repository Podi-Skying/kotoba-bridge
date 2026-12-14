// Reads Chinese aloud with the browser's built-in voices (works offline on
// iPhone). If no Chinese voice exists, it stays silent.

let preferredURI = ''

export function setPreferredVoice(uri: string) {
  preferredURI = uri
}

function synth(): SpeechSynthesis | null {
  return typeof window !== 'undefined' && 'speechSynthesis' in window ? window.speechSynthesis : null
}

/** Chinese voices available on this device, zh-CN first. */
export function chineseVoices(): SpeechSynthesisVoice[] {
  const s = synth()
  if (!s) return []
  const rank = (v: SpeechSynthesisVoice) => (v.lang.replace('_', '-').startsWith('zh-CN') ? 0 : v.lang.startsWith('zh-TW') ? 1 : 2)
  return s
    .getVoices()
    .filter((v) => v.lang.toLowerCase().replace('_', '-').startsWith('zh') || v.lang.startsWith('cmn'))
    .sort((a, b) => rank(a) - rank(b))
}

/** Calls back once the voice list is ready (it loads asynchronously). */
export function onVoicesReady(cb: () => void) {
  const s = synth()
  if (!s) return
  if (s.getVoices().length) cb()
  s.addEventListener?.('voiceschanged', cb, { once: true })
}

export function speak(text: string) {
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
    u.rate = 0.85
    s.speak(u)
  } catch {
    // Silent fallback.
  }
}
