import { describe, expect, it } from 'vitest'
import { clock, HARD_LIMIT_MS, limitFor, next, pickMimeType, STATUS_TEXT, type RecEvent, type RecState } from '../../src/recordings/machine'

const run = (events: RecEvent[], from: RecState = 'idle') => events.reduce(next, from)
const ok: RecEvent = { type: 'stopped', durationMs: 2400, bytes: 30_000 }

describe('recording state machine', () => {
  it('record → stop → save', () => {
    expect(run([{ type: 'tap_record' }])).toBe('requesting_permission')
    expect(run([{ type: 'tap_record' }, { type: 'permission_granted' }])).toBe('recording')
    expect(run([{ type: 'tap_record' }, { type: 'permission_granted' }, ok])).toBe('recorded')
    expect(run([{ type: 'tap_record' }, { type: 'permission_granted' }, ok, { type: 'save' }])).toBe('uploading')
    expect(run([{ type: 'tap_record' }, { type: 'permission_granted' }, ok, { type: 'save' }, { type: 'save_ok' }])).toBe('saved')
  })

  it('denied microphone, then trying again', () => {
    expect(run([{ type: 'tap_record' }, { type: 'permission_denied' }])).toBe('permission_denied')
    expect(run([{ type: 'tap_record' }], 'permission_denied')).toBe('requesting_permission')
  })

  it('silence or a tiny file is an empty recording, not a saved one', () => {
    expect(run([{ type: 'stopped', durationMs: 100, bytes: 9000 }], 'recording')).toBe('empty_recording')
    expect(run([{ type: 'stopped', durationMs: 3000, bytes: 10 }], 'recording')).toBe('empty_recording')
    expect(run([{ type: 'recorder_error' }], 'recording')).toBe('empty_recording')
    expect(run([{ type: 'save' }], 'empty_recording')).toBe('empty_recording')
  })

  it('a failed save keeps the draft and can be retried', () => {
    expect(run([{ type: 'save' }, { type: 'save_failed' }], 'recorded')).toBe('upload_failed')
    expect(run([{ type: 'save' }, { type: 'save_ok' }], 'upload_failed')).toBe('saved')
  })

  it('record again, delete, and reload', () => {
    expect(run([{ type: 'tap_record' }], 'saved')).toBe('requesting_permission')
    expect(run([{ type: 'delete' }], 'saved')).toBe('idle')
    expect(run([{ type: 'delete' }], 'recorded')).toBe('idle')
    expect(run([{ type: 'load', hasRecording: true, saved: true }])).toBe('saved')
    expect(run([{ type: 'load', hasRecording: true, saved: false }])).toBe('recorded')
    expect(run([{ type: 'load', hasRecording: false, saved: false }])).toBe('idle')
  })

  it('events that do not fit change nothing (double taps, late callbacks)', () => {
    expect(run([{ type: 'tap_record' }], 'recording')).toBe('recording')
    expect(run([{ type: 'tap_record' }], 'uploading')).toBe('uploading')
    expect(run([ok], 'idle')).toBe('idle')
    expect(run([{ type: 'save_ok' }], 'recorded')).toBe('recorded')
    expect(run([{ type: 'delete' }], 'recording')).toBe('recording')
    expect(run([{ type: 'load', hasRecording: true, saved: true }], 'recording')).toBe('recording')
  })

  it('an unsupported browser stays unsupported', () => {
    expect(run([{ type: 'unsupported' }, { type: 'tap_record' }])).toBe('unsupported')
  })

  it('never touches learning: no state is about boxes or scores', () => {
    for (const t of Object.values(STATUS_TEXT)) expect(t).not.toMatch(/ボックス|点|正解/)
  })
})

describe('limits and formats', () => {
  it('15 s for a word, 30 s for a sentence, never over 60 s', () => {
    expect(limitFor('word')).toBe(15_000)
    expect(limitFor('sentence')).toBe(30_000)
    expect(HARD_LIMIT_MS).toBe(60_000)
  })
  it('prefers audio/mp4 (iPhone), else webm/ogg, else the browser default', () => {
    expect(pickMimeType((t) => t === 'audio/mp4' || t === 'audio/webm')).toBe('audio/mp4')
    expect(pickMimeType((t) => t.startsWith('audio/webm'))).toBe('audio/webm;codecs=opus')
    expect(pickMimeType(() => false)).toBeUndefined()
    expect(pickMimeType(() => { throw new Error('x') })).toBeUndefined()
  })
  it('clock', () => {
    expect(clock(0)).toBe('0:00')
    expect(clock(7400)).toBe('0:07')
    expect(clock(65_000)).toBe('1:05')
  })
})
