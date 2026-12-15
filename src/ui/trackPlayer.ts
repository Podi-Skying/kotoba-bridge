// Plays the slideshow as continuous audio files (see core/audioTrack.ts)
// through one <audio> element, so it keeps going when the app is in the
// background or the screen is locked. Same controls as SlideshowRunner.

import type { Word } from '../core/content'
import {
  chunkRanges,
  cueAt,
  encodeWav,
  firstCueOfWord,
  planChunk,
  renderSamples,
  SAMPLE_RATE,
  silentWav,
  truncatePlan,
  type ChunkPlan,
} from '../core/audioTrack'
import { stepsForWord, type RunnerState, type SlideshowPrefs, type Step } from '../core/slideshow'
import { clipUrl } from './speech'
import { ownVoiceUrl } from '../recordings/voice'

/** One resolver for every sound: the learner's recording when chosen, else the AI clip. */
const soundUrl = (id: string, slow: boolean) => ownVoiceUrl(id, slow) ?? clipUrl(id, slow)

export interface TrackIO {
  show(step: Step, wordIndex: number, dir: 1 | -1 | 0): void
  onState(state: RunnerState & { preparing?: boolean }): void
  /** Where the current file is, for the lock screen. */
  onPosition?(position: number, duration: number): void
}

interface Chunk {
  plan: ChunkPlan
  url: string
  /** The sleep timer cut this chunk: stop at its end. */
  cut: boolean
}

// Decoded clips, shared by every chunk and every visit.
const pcmCache = new Map<string, Promise<Float32Array>>()

function decodeClip(url: string): Promise<Float32Array> {
  let p = pcmCache.get(url)
  if (!p) {
    p = (async () => {
      const res = await fetch(url)
      if (!res.ok) throw new Error(`clip ${res.status}`)
      const bytes = await res.arrayBuffer()
      // An offline context decodes and resamples to SAMPLE_RATE.
      const ctx = new OfflineAudioContext(1, SAMPLE_RATE, SAMPLE_RATE)
      const audio = await ctx.decodeAudioData(bytes)
      return audio.getChannelData(0).slice()
    })()
    p.catch(() => pcmCache.delete(url))
    pcmCache.set(url, p)
  }
  return p
}

/** True when this browser can build the audio files. */
export function canBuildTrack(): boolean {
  return typeof OfflineAudioContext !== 'undefined' && typeof Blob !== 'undefined' && typeof URL.createObjectURL === 'function'
}

export class TrackPlayer {
  readonly audio: HTMLAudioElement
  private ranges: [number, number][]
  private chunks = new Map<number, Promise<Chunk>>()
  private chunkIndex = 0
  private current: Chunk | null = null
  private cueIndex = -1
  private wordIndex = 0
  private stepIndex = 0
  private wantPlay = false
  private loading = 0
  private preparing = false
  private ended: RunnerState['ended']
  private sleepAt = 0 // seconds of audio left before the sleep timer, 0 = off
  private played = 0 // seconds of audio played since play() (for the sleep timer)
  private lastT = 0
  private raf = 0
  private destroyed = false
  private unlockUrl = URL.createObjectURL(new Blob([silentWav()], { type: 'audio/wav' }))

  constructor(
    private words: readonly Word[],
    private readonly prefs: SlideshowPrefs,
    private readonly io: TrackIO,
  ) {
    this.ranges = chunkRanges(words.length)
    const a = new Audio()
    a.preload = 'auto'
    a.dataset.testid = 'ss-audio'
    this.audio = a
    a.addEventListener('timeupdate', () => this.sync())
    a.addEventListener('seeked', () => this.sync())
    a.addEventListener('ended', () => void this.onEnded())
    // The system can pause us (call, Siri, AirPods out): follow it.
    a.addEventListener('pause', () => {
      if (a.src === this.current?.url && !a.ended && this.wantPlay && !this.preparing && !this.loading) {
        this.wantPlay = false
        this.emit()
      }
    })
    a.addEventListener('play', () => {
      if (a.src === this.current?.url && !this.wantPlay) {
        this.wantPlay = true
        this.emit()
      }
    })
    // Build the first chunk now, so the first tap can start at once.
    void this.chunk(0)
  }

  /** Resolves false when the first file cannot be built (no clips, no decoder). */
  firstChunk(): Promise<boolean> {
    return this.chunk(this.chunkOf(this.wordIndex)).then(
      () => true,
      () => false,
    )
  }

  get state(): RunnerState & { preparing: boolean } {
    return { playing: this.wantPlay, wordIndex: this.wordIndex, stepIndex: this.stepIndex, total: this.words.length, preparing: this.preparing, ...(this.ended ? { ended: this.ended } : {}) }
  }

  private emit() {
    this.io.onState(this.state)
  }

  private chunkOf(wordIndex: number): number {
    return Math.max(0, this.ranges.findIndex(([a, b]) => wordIndex >= a && wordIndex < b))
  }

  private chunk(i: number): Promise<Chunk> {
    let p = this.chunks.get(i)
    if (!p) {
      const [a, b] = this.ranges[i]
      p = (async () => {
        const urls = new Set<string>()
        const probe = planChunk(this.words, a, b, this.prefs, soundUrl, () => 0)
        for (const s of probe.segments) if (s.url) urls.add(s.url)
        const pcm = new Map<string, Float32Array>()
        await Promise.all([...urls].map(async (u) => pcm.set(u, await decodeClip(u))))
        const plan = planChunk(this.words, a, b, this.prefs, soundUrl, (u) => pcm.get(u)!.length / SAMPLE_RATE)
        const samples = renderSamples(plan, (u) => pcm.get(u)!)
        const url = URL.createObjectURL(new Blob([encodeWav(samples)], { type: 'audio/wav' }))
        return { plan, url, cut: false }
      })()
      p.catch(() => this.chunks.delete(i))
      this.chunks.set(i, p)
    }
    return p
  }

  /** Frees files more than one chunk behind or ahead. */
  private prune() {
    for (const [i, p] of this.chunks) {
      if (Math.abs(i - this.chunkIndex) > 1) {
        this.chunks.delete(i)
        void p.then((c) => URL.revokeObjectURL(c.url)).catch(() => {})
      }
    }
  }

  /** Loads chunk i and seeks to time t in it. */
  private async load(i: number, t: number, play: boolean): Promise<boolean> {
    this.loading++
    try {
      return await this.loadInner(i, t, play)
    } finally {
      this.loading--
    }
  }

  private async loadInner(i: number, t: number, play: boolean): Promise<boolean> {
    let c: Chunk
    try {
      this.preparing = true
      this.emit()
      c = await this.chunk(i)
    } catch {
      this.preparing = false
      this.wantPlay = false
      this.emit()
      return false
    }
    if (this.destroyed) return false
    this.preparing = false
    this.chunkIndex = i
    // Sleep timer: cut the file where the time runs out.
    if (this.sleepAt) {
      const left = this.sleepAt - this.played
      const r = truncatePlan(c.plan, t + Math.max(0, left))
      if (r.cut) {
        const samples = await this.samplesFor(r.plan)
        c = { plan: r.plan, url: URL.createObjectURL(new Blob([encodeWav(samples)], { type: 'audio/wav' })), cut: true }
      }
    }
    this.current = c
    const a = this.audio
    if (a.src !== c.url) a.src = c.url
    await new Promise<void>((resolve) => {
      if (a.readyState >= 1) return resolve()
      a.addEventListener('loadedmetadata', () => resolve(), { once: true })
      a.addEventListener('error', () => resolve(), { once: true })
    })
    a.currentTime = t
    this.lastT = t
    this.cueIndex = -1
    this.sync()
    // For tests and debugging, once loaded: [wordIndex, stepIndex, start] of each step.
    a.dataset.cues = JSON.stringify(c.plan.cues.map((x) => [x.wordIndex, x.stepIndex, Math.round(x.start * 1000) / 1000]))
    if (play && this.wantPlay) await a.play().catch(() => this.stopPlaying())
    this.emit()
    this.prune()
    if (this.chunkIndex + 1 < this.ranges.length) void this.chunk(this.chunkIndex + 1).catch(() => {})
    return true
  }

  private async samplesFor(plan: ChunkPlan) {
    const pcm = new Map<string, Float32Array>()
    await Promise.all(plan.segments.filter((s) => s.url).map(async (s) => pcm.set(s.url!, await decodeClip(s.url!))))
    return renderSamples(plan, (u) => pcm.get(u)!)
  }

  private stopPlaying() {
    this.wantPlay = false
    this.audio.pause()
    this.emit()
  }

  /** Shows the card for the current time. */
  private sync() {
    const c = this.current
    if (!c) return
    const t = this.audio.currentTime
    if (this.wantPlay && t > this.lastT) this.played += t - this.lastT
    this.lastT = t
    const i = cueAt(c.plan.cues, t)
    if (i >= 0 && i !== this.cueIndex) {
      const cue = c.plan.cues[i]
      const dir: 1 | -1 | 0 = cue.wordIndex > this.wordIndex ? 1 : cue.wordIndex < this.wordIndex ? -1 : 0
      this.cueIndex = i
      this.wordIndex = cue.wordIndex
      this.stepIndex = cue.stepIndex
      this.io.show(cue.step, cue.wordIndex, dir)
      this.emit()
    }
    this.io.onPosition?.(t, c.plan.seconds)
  }

  private tick = () => {
    this.raf = 0
    if (!this.wantPlay || this.destroyed) return
    this.sync()
    this.raf = requestAnimationFrame(this.tick)
  }

  private async onEnded() {
    const c = this.current
    if (!c || this.destroyed) return
    if (c.cut) {
      this.wantPlay = false
      this.ended = 'sleep'
      this.emit()
      return
    }
    if (this.chunkIndex + 1 >= this.ranges.length) {
      if (this.prefs.loop) {
        // くりかえし: the same element goes on (still allowed in the background).
        await this.restartWith(this.nextRound?.() ?? this.words)
        return
      }
      this.wantPlay = false
      this.ended = 'done'
      this.emit()
      return
    }
    // Still in the media session: the next file starts without a tap.
    await this.load(this.chunkIndex + 1, 0, true)
  }

  // ------------------------------------------------------------ controls

  seek(wordIndex: number) {
    if (this.wantPlay || wordIndex < 0 || wordIndex >= this.words.length) return
    this.wordIndex = wordIndex
    this.stepIndex = 0
  }

  showCurrent() {
    const w = this.words[this.wordIndex]
    if (!w) return
    this.io.show(stepsForWord(w, this.prefs)[this.stepIndex], this.wordIndex, 0)
  }

  /** Must be called from the tap: it unlocks the element for later plays. */
  play() {
    if (!this.words.length || this.wantPlay) return
    this.wantPlay = true
    this.ended = undefined
    this.played = 0
    this.sleepAt = this.prefs.sleep * 60
    const a = this.audio
    const resume = this.current && a.src === this.current.url && !a.ended && this.current.plan.cues.some((c) => c.wordIndex === this.wordIndex)
    if (resume) {
      // Continue from the start of the step on screen.
      const cue = this.current!.plan.cues.find((c) => c.wordIndex === this.wordIndex && c.stepIndex === this.stepIndex)
      if (cue && Math.abs(a.currentTime - cue.start) > cue.end - cue.start) a.currentTime = cue.start
      if (this.sleepAt && !this.current!.cut) {
        void this.load(this.chunkIndex, a.currentTime, true)
      } else void a.play().catch(() => this.stopPlaying())
    } else {
      // Play a moment of silence inside the tap, then the real file.
      a.src = this.unlockUrl
      void a.play().catch(() => {})
      const i = this.chunkOf(this.wordIndex)
      void this.chunk(i).then(
        (c) => {
          const at = c.plan.cues.find((x) => x.wordIndex === this.wordIndex && x.stepIndex === this.stepIndex) ?? c.plan.cues[0]
          return this.load(i, at?.start ?? 0, true)
        },
        () => this.stopPlaying(),
      )
    }
    this.emit()
    if (!this.raf) this.raf = requestAnimationFrame(this.tick)
  }

  pause() {
    if (!this.wantPlay) return
    this.wantPlay = false
    this.audio.pause()
    this.emit()
  }

  toggle() {
    if (this.wantPlay) this.pause()
    else this.play()
  }

  next() {
    if (this.wordIndex + 1 < this.words.length) void this.goToWord(this.wordIndex + 1, 1)
    else if (this.prefs.loop && this.words.length) void this.restartWith(this.nextRound?.() ?? this.words)
  }

  /** くりかえし: gives the word order for the next round (a new shuffle). */
  nextRound?: () => readonly Word[]

  /** Starts over from the first word with this list, on the same audio element. */
  async restartWith(words: readonly Word[]) {
    for (const p of this.chunks.values()) void p.then((c) => URL.revokeObjectURL(c.url)).catch(() => {})
    this.chunks.clear()
    this.words = words
    this.ranges = chunkRanges(words.length)
    this.current = null
    this.wordIndex = 0
    this.stepIndex = 0
    this.cueIndex = -1
    this.io.show(stepsForWord(words[0], this.prefs)[0], 0, 1)
    this.emit()
    await this.load(0, 0, this.wantPlay)
  }

  prev() {
    if (this.stepIndex > 0) void this.goToWord(this.wordIndex, -1)
    else if (this.wordIndex > 0) void this.goToWord(this.wordIndex - 1, -1)
  }

  prevWord() {
    if (this.wordIndex > 0) void this.goToWord(this.wordIndex - 1, -1)
  }

  /** Jumps to a time in the current file (lock screen scrubber). */
  seekTo(seconds: number) {
    if (!this.current) return
    this.audio.currentTime = Math.max(0, Math.min(seconds, this.current.plan.seconds))
    this.lastT = this.audio.currentTime
  }

  private async goToWord(wordIndex: number, dir: 1 | -1) {
    this.ended = undefined
    const i = this.chunkOf(wordIndex)
    const inThis = this.current && i === this.chunkIndex && firstCueOfWord(this.current.plan.cues, wordIndex) >= 0
    if (inThis) {
      const cue = this.current!.plan.cues[firstCueOfWord(this.current!.plan.cues, wordIndex)]
      this.audio.currentTime = cue.start
      this.lastT = cue.start
      this.cueIndex = -1
      this.wordIndex = wordIndex
      this.stepIndex = 0
      this.io.show(cue.step, wordIndex, dir)
      this.cueIndex = this.current!.plan.cues.indexOf(cue)
      this.emit()
      return
    }
    // Another file: show the word now, load its file.
    this.wordIndex = wordIndex
    this.stepIndex = 0
    this.cueIndex = -1
    this.io.show(stepsForWord(this.words[wordIndex], this.prefs)[0], wordIndex, dir)
    this.emit()
    const c = await this.chunk(i).catch(() => null)
    if (!c) return
    const k = firstCueOfWord(c.plan.cues, wordIndex)
    this.current = null
    await this.load(i, k >= 0 ? c.plan.cues[k].start : 0, this.wantPlay)
  }

  stop() {
    this.destroyed = true
    this.wantPlay = false
    cancelAnimationFrame(this.raf)
    this.audio.pause()
    this.audio.removeAttribute('src')
    this.audio.load()
    for (const p of this.chunks.values()) void p.then((c) => URL.revokeObjectURL(c.url)).catch(() => {})
    if (this.current?.cut) URL.revokeObjectURL(this.current.url)
    URL.revokeObjectURL(this.unlockUrl)
    this.chunks.clear()
  }
}
