import { describe, expect, it } from 'vitest'
import { DEFAULT_SETTINGS, makeBackup, parseBackup, type LearningCard } from '../../src/core/backup'

const card: LearningCard = {
  id: 'L05-W01|zhToJa',
  wordId: 'L05-W01',
  skill: 'zhToJa',
  box: 3,
  dueDay: '2026-12-20',
  lastAnsweredDay: '2026-12-16',
  lapsedFromBox: 4,
  createdDay: '2026-12-10',
}

describe('backup', () => {
  it('round-trips through JSON', () => {
    const b = makeBackup([card], [], { ...DEFAULT_SETTINGS, script: 'traditional' }, new Date('2026-12-14T00:00:00Z'))
    const parsed = parseBackup(JSON.stringify(b))
    expect(parsed.cards).toEqual([card])
    expect(parsed.settings.script).toBe('traditional')
    expect(parsed.version).toBe(1)
  })

  it('rejects files that are not backups', () => {
    expect(() => parseBackup('not json')).toThrow()
    expect(() => parseBackup('{"format":"other"}')).toThrow()
    expect(() => parseBackup(JSON.stringify({ ...makeBackup([], [], DEFAULT_SETTINGS), version: 99 }))).toThrow()
  })

  it('rejects broken cards', () => {
    const bad = { ...makeBackup([], [], DEFAULT_SETTINGS), cards: [{ ...card, dueDay: '2026-02-30' }] }
    expect(() => parseBackup(JSON.stringify(bad))).toThrow()
  })

  it('clamps out-of-range values', () => {
    const b = makeBackup([{ ...card, box: 12 }], [], { ...DEFAULT_SETTINGS, dailyNewLimit: 999 })
    const parsed = parseBackup(JSON.stringify(b))
    expect(parsed.cards[0].box).toBe(7)
    expect(parsed.settings.dailyNewLimit).toBe(20)
  })
})
