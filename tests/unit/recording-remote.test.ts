import { describe, expect, it } from 'vitest'
import { deleteRemote, latestByKey, listRemote, parseRemote, recordingFileName, recordingProperties, uploadRemote, visibleTo, type RemoteRecording } from '../../src/recordings/remote'
import { needsSignIn } from '../../src/recordings/cloud'

const meta = { wordId: 'L05-W01', kind: 'word' as const, languageCode: 'zh-CN', mimeType: 'audio/mp4', durationMs: 1234.4, createdAt: '2026-12-15T09:00:00.000Z' }

describe('Drive recordings', () => {
  it('file names follow the format', () => {
    expect(recordingFileName('L05-W01', 'word', 'audio/mp4')).toBe('recording-L05-W01-word.m4a')
    expect(recordingFileName('L05-W01', 'sentence', 'audio/webm;codecs=opus')).toBe('recording-L05-W01-sentence.webm')
  })

  it('properties round-trip; malformed files are skipped', () => {
    const props = recordingProperties(meta)
    expect(props.durationMs).toBe('1234')
    expect(Object.values(props).every((v) => typeof v === 'string')).toBe(true)
    expect(parseRemote({ id: 'f1', appProperties: props })).toEqual({ ...meta, durationMs: 1234, driveFileId: 'f1' })
    expect(parseRemote({ id: 'f2', appProperties: { ...props, kb: 'other' } })).toBeNull()
    expect(parseRemote({ id: 'f3', appProperties: { ...props, kind: 'song' } })).toBeNull()
    expect(parseRemote({ id: 'f4', appProperties: { ...props, wordId: '../x' } })).toBeNull()
    expect(parseRemote({ appProperties: props })).toBeNull()
    expect(parseRemote({ id: 'f5', appProperties: { ...props, mimeType: 'text/html' } })?.mimeType).toBe('audio/mp4')
  })

  it('keeps the newest per word and kind', () => {
    const a: RemoteRecording = { ...meta, driveFileId: 'old', createdAt: '2026-12-01' }
    const b: RemoteRecording = { ...meta, driveFileId: 'new', createdAt: '2026-12-10' }
    expect(latestByKey([b, a]).get('L05-W01|word')?.driveFileId).toBe('new')
  })

  it('a recording saved under one account is hidden from others', () => {
    expect(visibleTo(undefined, null)).toBe(true)
    expect(visibleTo('aya@example.com', 'aya@example.com')).toBe(true)
    expect(visibleTo('aya@example.com', 'kai@example.com')).toBe(false)
    expect(visibleTo('aya@example.com', null)).toBe(false)
  })

  it('upload sends metadata and audio in one multipart request; list pages; delete ignores 404', async () => {
    const calls: { url: string; init: RequestInit }[] = []
    const api = async (url: string, init: RequestInit & { token: string }) => {
      calls.push({ url, init })
      if (init.method === 'DELETE') throw new Error('drive 404 notFound')
      if (url.includes('pageToken')) return new Response(JSON.stringify({ files: [{ id: 'f2', appProperties: recordingProperties({ ...meta, kind: 'sentence' }) }] }))
      if (url.includes('/files?spaces')) return new Response(JSON.stringify({ nextPageToken: 'p2', files: [{ id: 'f1', appProperties: recordingProperties(meta) }, { id: 'sync' }] }))
      return new Response(JSON.stringify({ id: 'new-id' }))
    }
    expect(await uploadRemote(api, 't', new Blob([new Uint8Array([1, 2, 3])], { type: 'audio/mp4' }), meta)).toBe('new-id')
    const body = new TextDecoder().decode(calls[0].init.body as Uint8Array)
    expect(body).toContain('"parents":["appDataFolder"]')
    expect(body).toContain('"kb":"recording"')
    expect(body).toContain('Content-Type: audio/mp4')
    expect(calls[0].url).toContain('uploadType=multipart')
    const list = await listRemote(api, 't')
    expect(list.map((r) => r.driveFileId)).toEqual(['f1', 'f2'])
    await expect(deleteRemote(api, 't', 'gone')).resolves.toBeUndefined()
  })

  it('knows when the Google sign-in ran out', () => {
    expect(needsSignIn(new Error('interaction_required'))).toBe(true)
    expect(needsSignIn(new Error('drive 401 authError'))).toBe(true)
    expect(needsSignIn(new Error('Failed to fetch'))).toBe(false)
  })
})
