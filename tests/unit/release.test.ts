import { describe, expect, it } from 'vitest'
import { compareVersions, releaseProblems, shouldShowRelease } from '../../src/core/release'
import { RELEASE } from '../../src/data/release'

describe('release note', () => {
  it('the shipped note is well formed (at most 4 short lines)', () => {
    expect(releaseProblems(RELEASE)).toEqual([])
  })

  it('shown once per version, only after the first-run tour', () => {
    const v = '2026.12.15'
    expect(shouldShowRelease({ version: v, lastSeen: null, onboarded: true })).toBe(true)
    expect(shouldShowRelease({ version: v, lastSeen: '2026.12.01', onboarded: true })).toBe(true)
    expect(shouldShowRelease({ version: v, lastSeen: v, onboarded: true })).toBe(false)
    expect(shouldShowRelease({ version: v, lastSeen: null, onboarded: false })).toBe(false)
    // Going back a version never shows an older note.
    expect(shouldShowRelease({ version: v, lastSeen: '2026.12.20', onboarded: true })).toBe(false)
    expect(shouldShowRelease({ version: v, lastSeen: 'junk', onboarded: true })).toBe(true)
  })

  it('a missed note is simply replaced by the newest', () => {
    // Seen 12.01, missed 12.10, now 12.15: one check, one note (the newest).
    expect(shouldShowRelease({ version: '2026.12.15', lastSeen: '2026.12.01', onboarded: true })).toBe(true)
  })

  it('compares versions by number, with an optional same-day part', () => {
    expect(compareVersions('2026.12.15', '2026.12.15.2')).toBeLessThan(0)
    expect(compareVersions('2026.12.9', '2026.12.10')).toBeLessThan(0)
    expect(compareVersions('2027.01.01', '2026.12.31')).toBeGreaterThan(0)
  })

  it('flags bad notes', () => {
    expect(releaseProblems({ version: '12/15', bullets: [] })).toHaveLength(2)
    expect(releaseProblems({ version: '2026.12.15', bullets: ['a', 'b', 'c', 'd', 'e'] })).toContain('at most 4 lines')
  })
})
