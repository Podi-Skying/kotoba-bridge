// Recordings in the learner's own Google Drive, in the hidden app folder
// that only this app can see (the same place as the progress file). Each
// recording is one audio file; what it belongs to is kept on the file
// itself (Drive appProperties), so there is nothing to merge: Drive holds
// the saved version, this device keeps a copy to play offline.

import type { RecordingKind } from './machine'

export interface RemoteRecording {
  driveFileId: string
  wordId: string
  kind: RecordingKind
  languageCode: string
  mimeType: string
  durationMs: number
  createdAt: string
}

/** File name in Drive, e.g. recording-L05-W01-word.m4a */
export function recordingFileName(wordId: string, kind: RecordingKind, mimeType: string): string {
  const ext = /mp4|m4a|aac/.test(mimeType) ? 'm4a' : /webm/.test(mimeType) ? 'webm' : /ogg/.test(mimeType) ? 'ogg' : /wav/.test(mimeType) ? 'wav' : 'audio'
  return `recording-${wordId}-${kind}.${ext}`
}

/** The appProperties written on a recording's file (strings only, as Drive wants). */
export function recordingProperties(r: Omit<RemoteRecording, 'driveFileId'>): Record<string, string> {
  return {
    kb: 'recording',
    wordId: r.wordId,
    kind: r.kind,
    languageCode: r.languageCode,
    mimeType: r.mimeType,
    durationMs: String(Math.round(r.durationMs)),
    createdAt: r.createdAt,
  }
}

/** Reads a file listed by Drive; anything malformed is skipped (null). */
export function parseRemote(file: { id?: unknown; appProperties?: Record<string, unknown> }): RemoteRecording | null {
  const p = file.appProperties ?? {}
  if (typeof file.id !== 'string' || p.kb !== 'recording') return null
  if (typeof p.wordId !== 'string' || !/^[A-Za-z0-9-]+$/.test(p.wordId)) return null
  if (p.kind !== 'word' && p.kind !== 'sentence') return null
  const durationMs = Number(p.durationMs)
  return {
    driveFileId: file.id,
    wordId: p.wordId,
    kind: p.kind,
    languageCode: typeof p.languageCode === 'string' ? p.languageCode : 'zh-CN',
    mimeType: typeof p.mimeType === 'string' && /^audio\//.test(p.mimeType) ? p.mimeType : 'audio/mp4',
    durationMs: Number.isFinite(durationMs) ? durationMs : 0,
    createdAt: typeof p.createdAt === 'string' ? p.createdAt : '',
  }
}

/** Newest recording for each word and kind (an interrupted replace can leave two). */
export function latestByKey(list: readonly RemoteRecording[]): Map<string, RemoteRecording> {
  const out = new Map<string, RemoteRecording>()
  for (const r of list) {
    const k = `${r.wordId}|${r.kind}`
    const had = out.get(k)
    if (!had || r.createdAt > had.createdAt) out.set(k, r)
  }
  return out
}

/** Recordings saved under one Google account are shown only while it is signed in. */
export function visibleTo(owner: string | undefined, account: string | null | undefined): boolean {
  return !owner || owner === account
}

// ------------------------------------------------------------ Drive calls

type Api = (path: string, init: RequestInit & { token: string }) => Promise<Response>

const FILES = 'https://www.googleapis.com/drive/v3/files'

export async function listRemote(api: Api, token: string): Promise<RemoteRecording[]> {
  const q = encodeURIComponent("appProperties has { key='kb' and value='recording' }")
  const out: RemoteRecording[] = []
  let page = ''
  do {
    const r = await (await api(`${FILES}?spaces=appDataFolder&q=${q}&pageSize=1000&fields=nextPageToken,files(id,appProperties)${page ? `&pageToken=${encodeURIComponent(page)}` : ''}`, { token })).json()
    for (const f of r.files ?? []) {
      const rec = parseRemote(f)
      if (rec) out.push(rec)
    }
    page = r.nextPageToken ?? ''
  } while (page)
  return out
}

export async function uploadRemote(api: Api, token: string, blob: Blob, meta: Omit<RemoteRecording, 'driveFileId'>): Promise<string> {
  const boundary = `kb${Math.random().toString(36).slice(2)}`
  const head =
    `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n` +
    JSON.stringify({ name: recordingFileName(meta.wordId, meta.kind, meta.mimeType), parents: ['appDataFolder'], mimeType: meta.mimeType, appProperties: recordingProperties(meta) }) +
    `\r\n--${boundary}\r\nContent-Type: ${meta.mimeType}\r\n\r\n`
  // One byte buffer (not a Blob): every browser sends it with a known length.
  const enc = new TextEncoder()
  const parts = [enc.encode(head), new Uint8Array(await blob.arrayBuffer()), enc.encode(`\r\n--${boundary}--`)]
  const body = new Uint8Array(parts.reduce((n, p) => n + p.length, 0))
  let at = 0
  for (const p of parts) {
    body.set(p, at)
    at += p.length
  }
  const r = await api('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id', {
    token,
    method: 'POST',
    headers: { 'Content-Type': `multipart/related; boundary=${boundary}` },
    body,
  })
  return (await r.json()).id
}

export async function downloadRemote(api: Api, token: string, id: string, mimeType: string): Promise<Blob> {
  const r = await api(`${FILES}/${encodeURIComponent(id)}?alt=media`, { token })
  return new Blob([await r.arrayBuffer()], { type: mimeType })
}

/** Deletes a file; one that is already gone counts as deleted. */
export async function deleteRemote(api: Api, token: string, id: string): Promise<void> {
  try {
    await api(`${FILES}/${encodeURIComponent(id)}`, { token, method: 'DELETE' })
  } catch (e) {
    if (!/drive 404/.test(e instanceof Error ? e.message : String(e))) throw e
  }
}
