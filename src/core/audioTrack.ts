// Background-safe 輪播: instead of playing clip after clip with timers
// (iOS stops a page's timers when the app goes to the background or the
// screen locks), the slideshow is rendered into one continuous audio file
// per chunk of words, with the pauses as real silence. One <audio> element
// plays it, which iOS treats as normal media playback, and the cards follow
// its currentTime through a cue list.
//
// Pure functions only, so the plan, the samples and the WAV bytes can be
// tested in Node. Nothing here touches Leitner boxes or review logs.

import type { Word } from './content'
import { stepsForWord, type SlideshowPrefs, type Step } from './slideshow'

/** The clips are 24 kHz mono; render at the same rate (48 KB a second). */
export const SAMPLE_RATE = 24_000
/** Gap between two sounds of one step (normal, then slow). */
export const CUE_GAP_S = 0.35

export interface Segment {
  /** Clip URL, or null for silence. */
  url: string | null
  seconds: number
}

/** One step of the slideshow inside a chunk's audio. */
export interface TrackCue {
  /** Index in the whole word list (not in the chunk). */
  wordIndex: number
  stepIndex: number
  step: Step
  start: number
  end: number
}

export interface ChunkPlan {
  firstWord: number
  /** One past the last word. */
  endWord: number
  segments: Segment[]
  cues: TrackCue[]
  seconds: number
}

/** Word ranges of each chunk: a short first chunk so playback starts fast. */
export function chunkRanges(total: number, first = 5, size = 10): [number, number][] {
  const out: [number, number][] = []
  let i = 0
  while (i < total) {
    const n = out.length ? size : first
    out.push([i, Math.min(total, i + n)])
    i += n
  }
  return out
}

/**
 * Plans the audio of words [firstWord, endWord): each step's sounds in
 * order, a short gap between them, and the chosen pause after the step.
 * urlFor gives a sound's clip URL (null: no clip, the sound is skipped);
 * seconds gives a clip's length.
 */
export function planChunk(
  words: readonly Word[],
  firstWord: number,
  endWord: number,
  prefs: Pick<SlideshowPrefs, 'direction' | 'slowRepeat' | 'repeat' | 'pause'>,
  urlFor: (clipId: string, slow: boolean) => string | null,
  seconds: (url: string) => number,
): ChunkPlan {
  const segments: Segment[] = []
  const cues: TrackCue[] = []
  let t = 0
  const silence = (s: number) => {
    if (s <= 0) return
    const last = segments[segments.length - 1]
    if (last && last.url === null) last.seconds += s
    else segments.push({ url: null, seconds: s })
    t += s
  }
  for (let w = firstWord; w < endWord; w++) {
    stepsForWord(words[w], prefs).forEach((step, stepIndex) => {
      const start = t
      let sounds = 0
      for (const a of step.audio) {
        const url = urlFor(a.clipId, !!a.slow)
        if (!url) continue
        if (sounds++) silence(CUE_GAP_S)
        const s = seconds(url)
        segments.push({ url, seconds: s })
        t += s
      }
      silence(prefs.pause)
      cues.push({ wordIndex: w, stepIndex, step, start, end: t })
    })
  }
  return { firstWord, endWord, segments, cues, seconds: t }
}

/** The cue playing at time t (the last one once past the end). */
export function cueAt(cues: readonly TrackCue[], t: number): number {
  if (!cues.length) return -1
  let lo = 0
  let hi = cues.length - 1
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1
    if (cues[mid].start <= t + 1e-6) lo = mid
    else hi = mid - 1
  }
  return lo
}

/** Index of the first cue of a word in this chunk, or -1. */
export function firstCueOfWord(cues: readonly TrackCue[], wordIndex: number): number {
  return cues.findIndex((c) => c.wordIndex === wordIndex)
}

/**
 * Sleep timer: the chunk ends at the first step that would start at or
 * after `limit` seconds into it. Returns the shortened plan and whether it
 * was cut.
 */
export function truncatePlan(plan: ChunkPlan, limit: number): { plan: ChunkPlan; cut: boolean } {
  const keep = plan.cues.filter((c) => c.start < limit)
  if (keep.length === plan.cues.length) return { plan, cut: false }
  const end = keep.length ? keep[keep.length - 1].end : 0
  const segments: Segment[] = []
  let t = 0
  for (const s of plan.segments) {
    if (t >= end - 1e-9) break
    const take = Math.min(s.seconds, end - t)
    segments.push({ url: s.url, seconds: take })
    t += take
  }
  const endWord = keep.length ? keep[keep.length - 1].wordIndex + 1 : plan.firstWord
  return { plan: { ...plan, endWord, segments, cues: keep, seconds: end }, cut: true }
}

/** Joins the clips and silences into one sample buffer. */
export function renderSamples(plan: ChunkPlan, pcm: (url: string) => Float32Array, rate = SAMPLE_RATE): Float32Array {
  // Sample positions come from the planned times, so cues and audio never drift.
  const total = Math.round(plan.seconds * rate)
  const out = new Float32Array(total)
  let t = 0
  for (const s of plan.segments) {
    const at = Math.round(t * rate)
    if (s.url) {
      const data = pcm(s.url)
      const n = Math.min(data.length, Math.round(s.seconds * rate), total - at)
      if (n > 0) out.set(data.subarray(0, n), at)
    }
    t += s.seconds
  }
  return out
}

/** 16-bit mono PCM WAV. */
export function encodeWav(samples: Float32Array, rate = SAMPLE_RATE): ArrayBuffer {
  const buf = new ArrayBuffer(44 + samples.length * 2)
  const v = new DataView(buf)
  const str = (o: number, s: string) => [...s].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)))
  str(0, 'RIFF')
  v.setUint32(4, 36 + samples.length * 2, true)
  str(8, 'WAVE')
  str(12, 'fmt ')
  v.setUint32(16, 16, true)
  v.setUint16(20, 1, true) // PCM
  v.setUint16(22, 1, true) // mono
  v.setUint32(24, rate, true)
  v.setUint32(28, rate * 2, true)
  v.setUint16(32, 2, true)
  v.setUint16(34, 16, true)
  str(36, 'data')
  v.setUint32(40, samples.length * 2, true)
  for (let i = 0; i < samples.length; i++) {
    const x = Math.max(-1, Math.min(1, samples[i]))
    v.setInt16(44 + i * 2, x < 0 ? x * 0x8000 : x * 0x7fff, true)
  }
  return buf
}

/** A tiny silent WAV: played inside the tap so iOS lets this element play later. */
export function silentWav(seconds = 0.05, rate = SAMPLE_RATE): ArrayBuffer {
  return encodeWav(new Float32Array(Math.round(seconds * rate)), rate)
}
