import { describe, expect, it } from 'vitest'
import { DEFAULT_SETTINGS, type LearningCard, type ReviewLog } from '../../src/core/backup'
import { cardStamp, logKey, mergeCards, mergeLogs, mergeSettings } from '../../src/sync/merge'

const card = (id: string, box: number, extra: Partial<LearningCard> = {}): LearningCard => ({
  id,
  wordId: id.split(':')[0],
  skill: 'zhToJa',
  box,
  dueDay: '2026-12-20',
  createdDay: '2026-12-10',
  ...extra,
})
const log = (id: string | undefined, at: string, extra: Partial<ReviewLog> = {}): ReviewLog => ({
  id,
  cardId: 'W01:zhToJa',
  wordId: 'W01',
  skill: 'zhToJa',
  correct: true,
  isPractice: false,
  mode: 'review',
  boxBefore: 1,
  boxAfter: 2,
  answeredAt: at,
  ...extra,
})

describe('mergeCards', () => {
  it('keeps the newer copy of each card and adds cards from either side', () => {
    const local = [card('A', 3, { updatedAt: '2026-12-14T10:00:00Z' }), card('B', 1)]
    const remote = [card('A', 2, { updatedAt: '2026-12-14T09:00:00Z' }), card('C', 1)]
    const out = mergeCards(local, remote)
    expect(out.map((c) => [c.id, c.box])).toEqual([['A', 3], ['B', 1], ['C', 1]])
    const newerRemote = mergeCards(local, [card('A', 5, { updatedAt: '2026-12-14T11:00:00Z' })])
    expect(newerRemote.find((c) => c.id === 'A')!.box).toBe(5)
  })

  it('takes the cloud copy on a new device with no progress', () => {
    const remote = [card('A', 4, { updatedAt: '2026-12-14T09:00:00Z' })]
    expect(mergeCards([], remote)).toEqual(remote)
  })

  it('falls back to answer days for cards written before sync, then to the higher box', () => {
    expect(cardStamp(card('A', 1, { lastAnsweredDay: '2026-12-12' }))).toBe('2026-12-12')
    const out = mergeCards([card('A', 2, { lastAnsweredDay: '2026-12-12' })], [card('A', 3, { lastAnsweredDay: '2026-12-12' })])
    expect(out[0].box).toBe(3)
    // A timed write on the same day is newer than a day-only stamp.
    const timed = mergeCards([card('A', 2, { lastAnsweredDay: '2026-12-12' })], [card('A', 1, { updatedAt: '2026-12-12T08:00:00Z' })])
    expect(timed[0].box).toBe(1)
  })
})

describe('mergeLogs', () => {
  it('adds up answers and never counts one twice', () => {
    const a = log('x', '2026-12-14T01:00:00Z')
    const b = log('y', '2026-12-14T02:00:00Z')
    const c = log('z', '2026-12-14T03:00:00Z')
    const out = mergeLogs([a, b], [b, c])
    expect(out.map((l) => l.id)).toEqual(['x', 'y', 'z'])
  })
  it('matches old logs without ids by their contents', () => {
    const old = log(undefined, '2026-12-13T01:00:00Z')
    expect(mergeLogs([old], [{ ...old }])).toHaveLength(1)
    expect(logKey(old)).toContain('2026-12-13T01:00:00Z')
  })
})

describe('mergeSettings', () => {
  it('keeps the newer settings but each device keeps its own voice', () => {
    const local = { ...DEFAULT_SETTINGS, voiceURI: 'here', dailyNewLimit: 5, updatedAt: '2026-12-14T01:00:00Z' }
    const remote = { ...DEFAULT_SETTINGS, voiceURI: 'there', dailyNewLimit: 8, updatedAt: '2026-12-14T02:00:00Z' }
    expect(mergeSettings(local, remote)).toMatchObject({ dailyNewLimit: 8, voiceURI: 'here' })
    expect(mergeSettings({ ...local, updatedAt: '2026-12-14T03:00:00Z' }, remote).dailyNewLimit).toBe(5)
  })
  it('a fresh device (never changed settings) takes the cloud settings', () => {
    const remote = { ...DEFAULT_SETTINGS, script: 'traditional' as const, updatedAt: '2026-12-01T00:00:00Z' }
    expect(mergeSettings({ ...DEFAULT_SETTINGS }, remote).script).toBe('traditional')
    expect(mergeSettings(DEFAULT_SETTINGS, undefined)).toBe(DEFAULT_SETTINGS)
  })
})
