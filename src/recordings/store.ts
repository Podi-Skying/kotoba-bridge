// The learner's own recordings, in a database of their own: separate from
// the progress database (so the JSON backup and the progress sync never
// carry audio) and from the app's standard audio clips.

import { openDB, type DBSchema, type IDBPDatabase } from 'idb'
import type { RecordingKind } from './machine'

export interface UserRecording {
  /** `${wordId}|${kind}`, e.g. L05-W01|sentence */
  key: string
  wordId: string
  kind: RecordingKind
  languageCode: 'zh-CN'
  blob: Blob
  /** The recorder's real format (Blob.type), e.g. audio/mp4 */
  mimeType: string
  durationMs: number
  bytes: number
  createdAt: string
  /** false: a draft, kept so a reload or a failed save loses nothing. */
  saved: boolean
  /** Set once saved to Google Drive (this copy is then a cache). */
  driveFileId?: string
  /** The Google account it was saved under; shown only while that account is signed in. */
  owner?: string
}

// Stored as bytes, not a Blob: some WebKit modes (private browsing, test
// browsers) cannot put a Blob into IndexedDB; bytes work everywhere.
type StoredRecording = Omit<UserRecording, 'blob'> & { data: ArrayBuffer }

interface RecDB extends DBSchema {
  recordings: { key: string; value: StoredRecording }
}

const fromStored = ({ data, ...r }: StoredRecording): UserRecording => ({ ...r, blob: new Blob([data], { type: r.mimeType }) })

let dbp: Promise<IDBPDatabase<RecDB>> | null = null
const db = () =>
  (dbp ??= openDB<RecDB>('kotoba-bridge-recordings', 1, {
    upgrade(d) {
      d.createObjectStore('recordings', { keyPath: 'key' })
    },
  }))

export const recordingKey = (wordId: string, kind: RecordingKind) => `${wordId}|${kind}`

export async function getRecording(wordId: string, kind: RecordingKind): Promise<UserRecording | undefined> {
  const r = await (await db()).get('recordings', recordingKey(wordId, kind))
  return r ? fromStored(r) : undefined
}

export async function putRecording(r: Omit<UserRecording, 'key'>): Promise<UserRecording> {
  const rec = { ...r, key: recordingKey(r.wordId, r.kind) }
  const { blob, ...rest } = rec
  await (await db()).put('recordings', { ...rest, data: await blob.arrayBuffer() })
  return rec
}

export async function markSaved(wordId: string, kind: RecordingKind, cloud: { driveFileId?: string; owner?: string } = {}): Promise<void> {
  const d = await db()
  const r = await d.get('recordings', recordingKey(wordId, kind))
  if (r) await d.put('recordings', { ...r, saved: true, driveFileId: cloud.driveFileId, owner: cloud.owner })
}

export async function deleteRecording(wordId: string, kind: RecordingKind): Promise<void> {
  await (await db()).delete('recordings', recordingKey(wordId, kind))
}

/** Every recording on this device (for the own-voice index). */
export async function allRecordings(): Promise<UserRecording[]> {
  return (await (await db()).getAll('recordings')).map(fromStored)
}

/** Total size of all recordings, for the settings note. */
export async function recordingsSize(): Promise<{ count: number; bytes: number }> {
  const all = await (await db()).getAll('recordings')
  return { count: all.length, bytes: all.reduce((n, r) => n + r.bytes, 0) }
}
