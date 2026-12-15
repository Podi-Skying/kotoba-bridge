// Shared helpers for the audio scripts. Node 22.18+ (runs the TypeScript in
// src/core/audio.ts directly).
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { japaneseItems, speakItems, slowClipId } from '../src/core/audio.ts'

export const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
export const CLIP_DIR = join(ROOT, 'public/audio/zh')
export const JA_CLIP_DIR = join(ROOT, 'public/audio/ja')
export const MANIFEST_PATH = join(ROOT, 'public/audio/manifest.json')
export const RECORDINGS_DIR = join(ROOT, 'recordings')
const LESSONS = ['src/content/lesson05.json']

/** Every speakable item in every lesson. */
export function allItems() {
  return LESSONS.flatMap((p) => speakItems(JSON.parse(readFileSync(join(ROOT, p), 'utf8'))))
}

/** Japanese meanings of every word and word example, for the slideshow. */
export function allJapaneseItems() {
  return LESSONS.flatMap((p) => japaneseItems(JSON.parse(readFileSync(join(ROOT, p), 'utf8'))))
}

export { slowClipId }

export function readManifest() {
  if (!existsSync(MANIFEST_PATH)) return { version: 1, clips: {} }
  return JSON.parse(readFileSync(MANIFEST_PATH, 'utf8'))
}

export function writeManifest(manifest) {
  const sorted = Object.fromEntries(Object.entries(manifest.clips).sort(([a], [b]) => a.localeCompare(b)))
  writeFileSync(MANIFEST_PATH, `${JSON.stringify({ version: 1, clips: sorted }, null, 2)}\n`)
}

export const clipPath = (clipId, lang = 'zh') => join(lang === 'ja' ? JA_CLIP_DIR : CLIP_DIR, `${clipId}.mp3`)

/** Reads KEY=value lines from .env.local (never committed) into process.env. */
export function loadEnvLocal() {
  const p = join(ROOT, '.env.local')
  if (!existsSync(p)) return
  for (const line of readFileSync(p, 'utf8').split('\n')) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/)
    if (m && !(m[1] in process.env)) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '')
  }
}
