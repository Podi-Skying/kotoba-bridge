import { DEFAULT_SETTINGS, type LearningCard, type ReviewLog, type Settings } from '../core/backup'
import { applySync, exportBackup, onLocalChange, onRestore } from '../store'
import { downloadSnapshot, fetchAccount, getToken, signOutGoogle, syncAvailable, takeRedirectResult, uploadSnapshot, type GoogleAccount } from './google'
import { mergeCards, mergeLogs, mergeSettings } from './merge'
import { mergeUserWords, parseUserWords, type UserWordRecord } from '../core/userWords'

/**
 * Keeps progress the same on every device the learner signs in on with
 * Google. One file in their Drive's hidden app folder holds everything; a
 * sync downloads it, merges it with this device (newer cards win, answers
 * add up), saves the result here and uploads it back. It runs after sign-in,
 * when the app opens or comes back to the front, a few seconds after
 * answers, and from 「今すぐ同期」. Without a network the app simply keeps
 * working on this device and syncs next time.
 */

const ACCOUNT = 'kb-sync-account'
const LAST_AT = 'kb-sync-last-at'
/** Set by a restore from a backup file: the next sync uploads this device's copy as it is. */
const REPLACE = 'kb-sync-replace'
const SNAPSHOT_VERSION = 1

interface Snapshot {
  app: 'kotoba-bridge'
  version: number
  savedAt: string
  cards: LearningCard[]
  logs: ReviewLog[]
  settings: Settings
  /** Own cards and hidden cards (missing in copies from older versions). */
  words?: UserWordRecord[]
}

export type SyncPhase = 'off' | 'idle' | 'syncing' | 'error' | 'needs-sign-in'
export interface SyncState {
  account: GoogleAccount | null
  phase: SyncPhase
  lastAt?: string
  error?: string
}

const read = <T>(k: string): T | undefined => {
  try {
    const v = localStorage.getItem(k)
    return v ? (JSON.parse(v) as T) : undefined
  } catch {
    return undefined
  }
}
const write = (k: string, v: unknown) => {
  try {
    if (v === undefined) localStorage.removeItem(k)
    else localStorage.setItem(k, JSON.stringify(v))
  } catch {
    // storage blocked
  }
}

let state: SyncState = { account: null, phase: 'off' }
let loaded = false
const listeners = new Set<(s: SyncState) => void>()
const mergedListeners = new Set<() => void>()
function set(next: Partial<SyncState>) {
  state = { ...state, ...next }
  listeners.forEach((l) => l(state))
}
function load() {
  if (loaded) return
  loaded = true
  const account = read<GoogleAccount>(ACCOUNT) ?? null
  state = { account, phase: account ? 'idle' : 'off', lastAt: read<string>(LAST_AT) }
}

export function syncState(): SyncState {
  load()
  return state
}
/** Calls `fn` whenever the sign-in or sync status changes. Returns a function that stops it. */
export function onSyncState(fn: (s: SyncState) => void): () => void {
  listeners.add(fn)
  return () => void listeners.delete(fn)
}
/** Calls `fn` after a sync brought changes from another device into this one. */
export function onSyncMerged(fn: () => void) {
  mergedListeners.add(fn)
}

let running: Promise<void> | null = null
let again = false

/** Downloads, merges, saves here and uploads. One at a time; a request meanwhile runs once after. */
export function syncNow(interactive = false): Promise<void> {
  load()
  if (!state.account && !interactive) return Promise.resolve()
  if (running) {
    again = true
    return running
  }
  running = (async () => {
    set({ phase: 'syncing', error: undefined })
    try {
      const t = await getToken(interactive, state.account?.email)
      if (!state.account) {
        const account = await fetchAccount(t)
        write(ACCOUNT, account)
        set({ account })
      }
      const remote = await downloadSnapshot(t)
      const snap = remote?.body as Partial<Snapshot> | undefined
      if (snap && (snap.app !== 'kotoba-bridge' || !Array.isArray(snap.cards) || !Array.isArray(snap.logs))) throw new Error('bad-file')
      if (snap?.version && snap.version > SNAPSHOT_VERSION) throw new Error('newer-version')

      const mine = await exportBackup()
      const replace = read<boolean>(REPLACE) === true
      let out: Snapshot
      if (snap && !replace) {
        const cards = mergeCards(mine.cards, snap.cards ?? [])
        const logs = mergeLogs(mine.logs, snap.logs ?? [])
        const settings = mergeSettings(mine.settings, snap.settings ? { ...DEFAULT_SETTINGS, ...snap.settings } : undefined)
        const words = mergeUserWords(mine.words ?? [], parseUserWords(snap.words))
        const before = JSON.stringify([mine.cards, mine.logs.length, mine.settings, mine.words ?? []])
        await applySync(cards, logs, settings, words)
        out = { app: 'kotoba-bridge', version: SNAPSHOT_VERSION, savedAt: new Date().toISOString(), cards, logs, settings, words }
        if (JSON.stringify([cards, logs.length, settings, words]) !== before) mergedListeners.forEach((fn) => fn())
      } else {
        out = { app: 'kotoba-bridge', version: SNAPSHOT_VERSION, savedAt: new Date().toISOString(), cards: mine.cards, logs: mine.logs, settings: mine.settings, words: mine.words ?? [] }
      }
      await uploadSnapshot(t, out, remote?.id ?? null)
      write(REPLACE, undefined)
      write(LAST_AT, out.savedAt)
      set({ phase: 'idle', lastAt: out.savedAt })
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e)
      // The hour-long token ran out: wait for one tap on 「もう一度ログイン」.
      const needsTap = /interaction|consent|login|denied|access_denied|immediate_failed/i.test(msg)
      set({ phase: needsTap && !interactive ? 'needs-sign-in' : 'error', error: msg })
      if (interactive) throw e
    } finally {
      running = null
      if (again) {
        again = false
        void syncNow()
      }
    }
  })()
  return running
}

/** Starts Google's sign-in (leaves the page) or, when a token is still valid, syncs right away. */
export async function signIn() {
  await syncNow(true)
}

export async function signOut() {
  await signOutGoogle()
  write(ACCOUNT, undefined)
  write(LAST_AT, undefined)
  write(REPLACE, undefined)
  set({ account: null, phase: 'off', lastAt: undefined, error: undefined })
}

/** Japanese text for a sync error, with what to do about it. */
export function syncErrorText(error: string | undefined): string {
  const e = error ?? ''
  if (e === 'drive-scope' || /SCOPE_INSUFFICIENT|insufficient/i.test(e))
    return 'Google ドライブへのアクセスが許可されていません。もう一度ログインして、「ドライブ」のチェックを入れてください。'
  if (/SERVICE_DISABLED|accessNotConfigured|drive 403/i.test(e))
    return 'Google ドライブの設定が まだ有効になっていません（Drive API）。管理している人に知らせてください。'
  if (/access_denied|denied/i.test(e)) return 'ログインが キャンセルされました。'
  if (e === 'state-mismatch') return 'ログインを確認できませんでした。もう一度お試しください。'
  if (e === 'bad-file' || e === 'newer-version') return 'ドライブの記録を読み込めませんでした。アプリを最新にしてください。'
  if (/Failed to fetch|NetworkError|Load failed|network/i.test(e)) return 'オフラインです。記録はこの iPhone に保存されています。'
  return `同期できませんでした（${e}）。`
}

let started = false
/** Starts automatic syncing: after sign-in, on open, after answers, and when the app returns to the front. */
export function startAutoSync() {
  if (started || !syncAvailable()) return
  started = true
  load()
  let timer: number | undefined
  const soon = () => {
    if (!state.account) return
    window.clearTimeout(timer)
    timer = window.setTimeout(() => void syncNow(), 5000)
  }
  onLocalChange(soon)
  onRestore(() => {
    write(REPLACE, true)
    soon()
  })
  let lastFront = Date.now()
  document.addEventListener('visibilitychange', () => {
    if (!state.account) return
    if (document.visibilityState === 'hidden' && timer !== undefined) {
      window.clearTimeout(timer)
      timer = undefined
      void syncNow()
    } else if (document.visibilityState === 'visible' && Date.now() - lastFront > 60_000) {
      lastFront = Date.now()
      void syncNow()
    }
  })
  // Back from Google's sign-in page: sync with the new token, or say why not.
  const back = takeRedirectResult()
  if (back === 'ok') void syncNow(true).catch(() => {})
  else if (back) set({ phase: 'error', error: back })
  else if (state.account) void syncNow()
}
