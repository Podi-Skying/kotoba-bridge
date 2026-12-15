// The own-voice resolver for the app: the learner's choice (Settings
// default + per card), and the saved recordings on this device as stable
// object URLs. speech.ts and the 自動再生 file builder both ask here first.

import { chooseVoice, parseOverrides, slotForClip, slotKey, type VoiceChoice, type VoiceSlot } from '../core/voiceSource'
import { cloudAccount } from './cloud'
import { visibleTo } from './remote'
import { allRecordings, type UserRecording } from './store'

const DEFAULT_KEY = 'kb-voice-default'
const OVERRIDE_KEY = 'kb-voice-override'

const read = (k: string) => {
  try {
    return localStorage.getItem(k)
  } catch {
    return null
  }
}
const write = (k: string, v: string) => {
  try {
    localStorage.setItem(k, v)
  } catch {
    // private mode
  }
}

export function voiceDefault(): VoiceChoice {
  return read(DEFAULT_KEY) === 'own' ? 'own' : 'ai'
}
export function setVoiceDefault(v: VoiceChoice) {
  write(DEFAULT_KEY, v)
  changed()
}

function overrides(): Record<string, VoiceChoice> {
  try {
    return parseOverrides(JSON.parse(read(OVERRIDE_KEY) ?? 'null'))
  } catch {
    return {}
  }
}
export function voiceOverride(slot: VoiceSlot): VoiceChoice | undefined {
  return overrides()[slotKey(slot)]
}
export function setVoiceOverride(slot: VoiceSlot, v: VoiceChoice) {
  const o = overrides()
  o[slotKey(slot)] = v
  write(OVERRIDE_KEY, JSON.stringify(o))
  changed()
}

// Saved recordings on this device, as object URLs that stay the same while
// the recording does (so decoded audio can be cached by URL).
const urls = new Map<string, { url: string; createdAt: string }>()
let loaded: Promise<void> | null = null

export function loadOwnVoices(): Promise<void> {
  loaded ??= refreshOwnVoices()
  return loaded
}

export async function refreshOwnVoices(): Promise<void> {
  let list: UserRecording[] = []
  try {
    list = await allRecordings()
  } catch {
    // No database (private mode): AI only.
  }
  const account = cloudAccount()
  const keep = new Set<string>()
  for (const r of list) {
    if (!r.saved || !visibleTo(r.owner, account)) continue
    keep.add(r.key)
    const had = urls.get(r.key)
    if (had?.createdAt === r.createdAt) continue
    if (had) URL.revokeObjectURL(had.url)
    urls.set(r.key, { url: URL.createObjectURL(r.blob), createdAt: r.createdAt })
  }
  for (const [k, v] of urls) {
    if (!keep.has(k)) {
      URL.revokeObjectURL(v.url)
      urls.delete(k)
    }
  }
  changed()
}

export function hasOwnVoice(slot: VoiceSlot): boolean {
  return urls.has(slotKey(slot))
}

/** The learner's recording URL for a clip, when it should be played instead of the AI clip. */
export function ownVoiceUrl(clipId: string | undefined, slow = false): string | null {
  if (!clipId) return null
  const slot = slotForClip(clipId)
  if (!slot) return null
  const key = slotKey(slot)
  const use = chooseVoice({ defaultChoice: voiceDefault(), override: overrides()[key], hasRecording: urls.has(key), slow })
  return use === 'own' ? urls.get(key)!.url : null
}

/** True when the learner asked for their own voice but there is no saved recording yet. */
export function ownVoiceMissing(slot: VoiceSlot): boolean {
  const want = voiceOverride(slot) ?? voiceDefault()
  return want === 'own' && !hasOwnVoice(slot)
}

const listeners = new Set<() => void>()
function changed() {
  listeners.forEach((l) => l())
}
export function onVoiceChange(fn: () => void): () => void {
  listeners.add(fn)
  return () => void listeners.delete(fn)
}
