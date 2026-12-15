import { describe, expect, it } from 'vitest'
import { next } from '../../src/recordings/machine'
import { isDigitalSilence, SILENCE_PEAK } from '../../src/recordings/recorder'
import { rubyGroups } from '../../src/ui/components'

describe('microphone held by a call', () => {
  it('mic_busy comes from recording or asking, and a new tap tries again', () => {
    expect(next('recording', { type: 'mic_busy' })).toBe('mic_busy')
    expect(next('requesting_permission', { type: 'mic_busy' })).toBe('mic_busy')
    expect(next('mic_busy', { type: 'tap_record' })).toBe('requesting_permission')
  })
  it('only digital silence counts, never a quiet voice', () => {
    expect(isDigitalSilence(0, true)).toBe(true)
    expect(isDigitalSilence(SILENCE_PEAK / 2, true)).toBe(true)
    // A whisper with room noise peaks far above this.
    expect(isDigitalSilence(0.003, true)).toBe(false)
    // Nothing measured (no meter on this browser): never blame a call.
    expect(isDigitalSilence(0, false)).toBe(false)
  })
})

describe('kinsoku: punctuation never starts a line', () => {
  const p = (s: string) => [...s].map((c) => [c, /[。，、？！」）]|[「（]/.test(c) ? '' : 'x'] as [string, string])
  const groups = (s: string) => rubyGroups(p(s)).map((g) => g.map((x) => x[0]).join(''))
  it('closing marks join the character before', () => {
    expect(groups('我们散步吧。')).toEqual(['我', '们', '散', '步', '吧。'])
    expect(groups('你好！你呢？')).toEqual(['你', '好！', '你', '呢？'])
  })
  it('opening marks join the character after; closing quote with the full stop', () => {
    expect(groups('他说「好」。')).toEqual(['他', '说', '「好」。'])
  })
})
