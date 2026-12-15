// Short, quiet answer sounds, made with Web Audio (no files to download).
// They play on the same frame as the visual feedback.

let ctx: AudioContext | null = null
let enabled = true

export function setSoundsEnabled(on: boolean) {
  enabled = on
}

export function soundsEnabled() {
  return enabled
}

function audio(): AudioContext | null {
  if (!enabled) return null
  try {
    ctx ??= new AudioContext()
    if (ctx.state === 'suspended') void ctx.resume()
    return ctx
  } catch {
    return null
  }
}

function tone(c: AudioContext, freq: number, start: number, length: number, gain: number) {
  const osc = c.createOscillator()
  const g = c.createGain()
  osc.type = 'sine'
  osc.frequency.value = freq
  g.gain.setValueAtTime(0, start)
  g.gain.linearRampToValueAtTime(gain, start + 0.012)
  g.gain.exponentialRampToValueAtTime(0.0001, start + length)
  osc.connect(g).connect(c.destination)
  osc.start(start)
  osc.stop(start + length + 0.02)
}

/** A soft two-note chime, like a small bell. */
export function playCorrect() {
  const c = audio()
  if (!c) return
  const t = c.currentTime
  tone(c, 1046.5, t, 0.22, 0.07) // C6
  tone(c, 1568, t + 0.07, 0.3, 0.06) // G6
}

/** A low, gentle "hm" — never a buzzer. */
export function playWrong() {
  const c = audio()
  if (!c) return
  const t = c.currentTime
  tone(c, 330, t, 0.16, 0.06)
  tone(c, 262, t + 0.09, 0.24, 0.05)
}

/** A light tick for a matched pair. */
export function playMatch() {
  const c = audio()
  if (!c) return
  tone(c, 1318.5, c.currentTime, 0.12, 0.05)
}
