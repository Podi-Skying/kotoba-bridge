// Glue between the recording panel and Google Drive: which account is
// signed in, the list of recordings saved there (read once per visit),
// and save / download / delete with that account's token.

import { api, getToken } from '../sync/google'
import { syncState } from '../sync/sync'
import type { RecordingKind } from './machine'
import { deleteRemote, downloadRemote, latestByKey, listRemote, uploadRemote, type RemoteRecording } from './remote'

/** The signed-in Google account, or null. */
export function cloudAccount(): string | null {
  return syncState().account?.email || null
}

let index: { account: string; list: Promise<Map<string, RemoteRecording>> } | null = null

/** Recordings in Drive for the signed-in account (empty when signed out or offline). */
export function remoteIndex(): Promise<Map<string, RemoteRecording>> {
  const account = cloudAccount()
  if (!account) return Promise.resolve(new Map())
  if (index?.account !== account) {
    const list = getToken(false)
      .then((t) => listRemote(api, t))
      .then(latestByKey)
    index = { account, list }
    // Not reachable now (offline, token expired): try again next time.
    list.catch(() => {
      if (index?.list === list) index = null
    })
  }
  return index.list.catch(() => new Map())
}

function remember(r: RemoteRecording | null, wordId: string, kind: RecordingKind) {
  if (!index) return
  const list = index.list
  index.list = list.then((m) => {
    const next = new Map(m)
    if (r) next.set(`${wordId}|${kind}`, r)
    else next.delete(`${wordId}|${kind}`)
    return next
  })
}

/** Uploads; the older file of the same word and kind is deleted afterwards. */
export async function saveToDrive(blob: Blob, meta: Omit<RemoteRecording, 'driveFileId'>, previousId?: string): Promise<{ driveFileId: string; owner: string }> {
  const owner = cloudAccount()
  if (!owner) throw new Error('signed-out')
  const t = await getToken(false)
  const driveFileId = await uploadRemote(api, t, blob, meta)
  remember({ ...meta, driveFileId }, meta.wordId, meta.kind)
  if (previousId && previousId !== driveFileId) await deleteRemote(api, t, previousId).catch(() => {})
  return { driveFileId, owner }
}

export async function downloadFromDrive(r: RemoteRecording): Promise<Blob> {
  return downloadRemote(api, await getToken(false), r.driveFileId, r.mimeType)
}

export async function deleteFromDrive(driveFileId: string, wordId: string, kind: RecordingKind): Promise<void> {
  await deleteRemote(api, await getToken(false), driveFileId)
  remember(null, wordId, kind)
}

/** True when the error means the hour-long Google token ran out (one tap signs in again). */
export function needsSignIn(e: unknown): boolean {
  return /interaction_required|drive-scope|drive 401/.test(e instanceof Error ? e.message : String(e))
}
