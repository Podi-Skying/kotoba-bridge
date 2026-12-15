// お手本の声: which voice reads a word or an example aloud, the AI clip or
// the learner's own saved recording. One rule for every place that plays
// sound (buttons, study, review, matching, 自動再生 and its background
// file). Pure, so it can be tested in Node.
//
// The AI clips are never changed or removed; a recording only takes their
// place when chosen and when one exists. Slow playback always uses the AI
// slow clip (a slowed-down recording sounds wrong). Nothing here touches
// Leitner boxes.

export type VoiceChoice = 'ai' | 'own'
export type VoiceSlot = { wordId: string; kind: 'word' | 'sentence' }

/** Which recording slot a clip id stands for: word clips and example clips only. */
export function slotForClip(clipId: string): VoiceSlot | null {
  if (/-ja$|-slow$|-P\d|-pex/.test(clipId)) return null
  // Textbook words (L05-W01) and the learner's own cards (custom-<uuid>).
  const ex = /^(.+-W\d+|custom-[0-9a-f-]+)-ex$/.exec(clipId)
  if (ex) return { wordId: ex[1], kind: 'sentence' }
  if (/^[A-Za-z0-9]+-W\d+$/.test(clipId) || /^custom-[0-9a-f-]+$/.test(clipId)) return { wordId: clipId, kind: 'word' }
  return null
}

export const slotKey = (s: VoiceSlot) => `${s.wordId}|${s.kind}`

/** The voice to use: the card's own choice wins over the default; no recording means AI. */
export function chooseVoice(o: { defaultChoice: VoiceChoice; override?: VoiceChoice; hasRecording: boolean; slow?: boolean }): VoiceChoice {
  if (o.slow) return 'ai'
  const want = o.override ?? o.defaultChoice
  return want === 'own' && o.hasRecording ? 'own' : 'ai'
}

/** Reads stored choices; anything unknown is dropped. */
export function parseOverrides(raw: unknown): Record<string, VoiceChoice> {
  const out: Record<string, VoiceChoice> = {}
  if (!raw || typeof raw !== 'object') return out
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (/^[A-Za-z0-9-]+\|(word|sentence)$/.test(k) && (v === 'ai' || v === 'own')) out[k] = v
  }
  return out
}
