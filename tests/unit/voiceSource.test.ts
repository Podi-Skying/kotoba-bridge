import { describe, expect, it } from 'vitest'
import { chooseVoice, parseOverrides, slotForClip, slotKey } from '../../src/core/voiceSource'

describe('お手本の声 resolver', () => {
  it('maps clip ids to recording slots (word and example only)', () => {
    expect(slotForClip('L05-W01')).toEqual({ wordId: 'L05-W01', kind: 'word' })
    expect(slotForClip('L05-W01-ex')).toEqual({ wordId: 'L05-W01', kind: 'sentence' })
    expect(slotForClip('L05-W01-ja')).toBeNull() // Japanese meaning: always the AI voice
    expect(slotForClip('L05-W01-ex-ja')).toBeNull()
    expect(slotForClip('L05-W01-slow')).toBeNull()
    expect(slotForClip('L05-P1-ex1')).toBeNull() // grammar patterns have no recordings
    expect(slotKey({ wordId: 'L05-W01', kind: 'sentence' })).toBe('L05-W01|sentence')
  })

  it('recording → AI: the card choice wins over the default; no recording means AI', () => {
    expect(chooseVoice({ defaultChoice: 'ai', hasRecording: true })).toBe('ai')
    expect(chooseVoice({ defaultChoice: 'own', hasRecording: true })).toBe('own')
    expect(chooseVoice({ defaultChoice: 'own', hasRecording: false })).toBe('ai')
    expect(chooseVoice({ defaultChoice: 'own', override: 'ai', hasRecording: true })).toBe('ai')
    expect(chooseVoice({ defaultChoice: 'ai', override: 'own', hasRecording: true })).toBe('own')
    expect(chooseVoice({ defaultChoice: 'ai', override: 'own', hasRecording: false })).toBe('ai')
  })

  it('slow playback always uses the AI slow clip', () => {
    expect(chooseVoice({ defaultChoice: 'own', override: 'own', hasRecording: true, slow: true })).toBe('ai')
  })

  it('stored choices are checked', () => {
    expect(parseOverrides({ 'L05-W01|word': 'own', 'L05-W02|sentence': 'ai', bad: 'own', 'L05-W03|word': 'x' })).toEqual({ 'L05-W01|word': 'own', 'L05-W02|sentence': 'ai' })
    expect(parseOverrides(null)).toEqual({})
  })
})
