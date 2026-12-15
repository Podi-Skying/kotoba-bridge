import { describe, expect, it } from 'vitest'
import { LESSON_5, wordById } from '../../src/core/content'
import { CUE_GAP_S, chunkRanges, cueAt, encodeWav, firstCueOfWord, planChunk, renderSamples, SAMPLE_RATE, silentWav, truncatePlan } from '../../src/core/audioTrack'
import { DEFAULT_PREFS, playlist, type SlideshowPrefs } from '../../src/core/slideshow'
import { seeded } from './seeded'

const words = ['L05-W01', 'L05-W02', 'L05-W03'].map((id) => wordById(LESSON_5, id))
const url = (id: string, slow: boolean) => `${id}${slow ? '-slow' : ''}.mp3`
// Every clip lasts 1 s, slow ones 2 s.
const secs = (u: string) => (u.includes('-slow') ? 2 : 1)
const prefs = (p: Partial<SlideshowPrefs> = {}) => ({ ...DEFAULT_PREFS, ...p })

describe('chunks', () => {
  it('a short first chunk, then 10 words each', () => {
    expect(chunkRanges(30)).toEqual([[0, 5], [5, 15], [15, 25], [25, 30]])
    expect(chunkRanges(3)).toEqual([[0, 3]])
    expect(chunkRanges(0)).toEqual([])
  })
})

describe('planChunk', () => {
  it('each step: its sounds, then the pause; cues match the audio', () => {
    const plan = planChunk(words, 0, 1, prefs({ pause: 2 }), url, secs)
    // W01 has an example: word-zh, word-ja, ex-zh, ex-ja; 1 s each + 2 s pause.
    expect(plan.cues.map((c) => [c.step.face, c.start, c.end])).toEqual([
      ['word-zh', 0, 3],
      ['word-ja', 3, 6],
      ['ex-zh', 6, 9],
      ['ex-ja', 9, 12],
    ])
    expect(plan.seconds).toBe(12)
    expect(plan.segments.reduce((n, s) => n + s.seconds, 0)).toBe(12)
    expect(plan.segments.slice(0, 3)).toEqual([
      { url: 'L05-W01.mp3', seconds: 1 },
      { url: null, seconds: 2 },
      { url: 'L05-W01-ja.mp3', seconds: 1 },
    ])
  })

  it('slow repeat adds the slow clip after a short gap', () => {
    const plan = planChunk(words, 0, 1, prefs({ pause: 1, slowRepeat: true }), url, secs)
    const first = plan.cues[0]
    expect(first.end - first.start).toBeCloseTo(1 + CUE_GAP_S + 2 + 1)
    expect(plan.segments[2]).toEqual({ url: 'L05-W01-slow.mp3', seconds: 2 })
  })

  it('repeats and direction come from the prefs; word indexes are global', () => {
    const plan = planChunk(words, 1, 3, prefs({ repeat: 2, direction: 'jaToZh' }), url, secs)
    expect(plan.cues[0]).toMatchObject({ wordIndex: 1, stepIndex: 0 })
    expect(plan.cues[0].step.face).toBe('word-ja')
    expect(plan.cues.filter((c) => c.wordIndex === 1)).toHaveLength(8)
    expect(firstCueOfWord(plan.cues, 2)).toBe(8)
    expect(firstCueOfWord(plan.cues, 0)).toBe(-1)
  })

  it('a sound without a clip is left out, the step stays', () => {
    const plan = planChunk(words, 0, 1, prefs({ pause: 1 }), (id) => (id.endsWith('-ja') ? null : `${id}.mp3`), secs)
    expect(plan.cues[1]).toMatchObject({ start: 2, end: 3 })
  })

  it('shuffle is applied to the word list before planning', () => {
    const order = playlist(['a', 'b', 'c', 'd'], true, seeded(3))
    expect(order.slice().sort()).toEqual(['a', 'b', 'c', 'd'])
  })
})

describe('cueAt', () => {
  const plan = planChunk(words, 0, 2, prefs({ pause: 2 }), url, secs)
  it('finds the step on screen for any time', () => {
    expect(cueAt(plan.cues, 0)).toBe(0)
    expect(cueAt(plan.cues, 2.99)).toBe(0)
    expect(cueAt(plan.cues, 3)).toBe(1)
    expect(cueAt(plan.cues, 12.5)).toBe(4)
    expect(cueAt(plan.cues, 999)).toBe(plan.cues.length - 1)
    expect(cueAt([], 1)).toBe(-1)
  })
})

describe('sleep timer', () => {
  it('cuts at the first step that would start after the time', () => {
    const plan = planChunk(words, 0, 3, prefs({ pause: 2 }), url, secs)
    const { plan: cut, cut: was } = truncatePlan(plan, 7)
    expect(was).toBe(true)
    expect(cut.cues.map((c) => c.start)).toEqual([0, 3, 6])
    expect(cut.seconds).toBe(9)
    expect(cut.segments.reduce((n, s) => n + s.seconds, 0)).toBeCloseTo(9)
    expect(cut.endWord).toBe(1)
    expect(truncatePlan(plan, 1e6).cut).toBe(false)
  })
})

describe('samples and WAV', () => {
  it('clips land at their planned time, silence in between', () => {
    const plan = planChunk(words, 0, 1, prefs({ pause: 1 }), url, secs)
    const rate = 10
    const out = renderSamples(plan, (u) => new Float32Array(rate * secs(u)).fill(u.includes('-ja') ? 0.5 : 0.25), rate)
    expect(out.length).toBe(plan.seconds * rate)
    expect(out[0]).toBe(0.25) // word-zh
    expect(out[15]).toBe(0) // pause
    expect(out[25]).toBe(0.5) // word-ja at 2 s
  })

  it('a clip longer than planned is cut, never shifts later cues', () => {
    const plan = planChunk(words, 0, 1, prefs({ pause: 1 }), url, () => 1)
    const out = renderSamples(plan, () => new Float32Array(50).fill(1), 10)
    expect(out[15]).toBe(0)
  })

  it('encodes 16-bit mono WAV', () => {
    const wav = new DataView(encodeWav(new Float32Array([0, 1, -1, 2]), SAMPLE_RATE))
    const tag = (o: number) => String.fromCharCode(...[0, 1, 2, 3].map((i) => wav.getUint8(o + i)))
    expect([tag(0), tag(8), tag(12), tag(36)]).toEqual(['RIFF', 'WAVE', 'fmt ', 'data'])
    expect(wav.getUint16(22, true)).toBe(1)
    expect(wav.getUint32(24, true)).toBe(SAMPLE_RATE)
    expect(wav.getUint32(40, true)).toBe(8)
    expect([0, 1, 2, 3].map((i) => wav.getInt16(44 + i * 2, true))).toEqual([0, 32767, -32768, 32767])
    expect(silentWav(0.05).byteLength).toBe(44 + 0.05 * SAMPLE_RATE * 2)
  })
})
