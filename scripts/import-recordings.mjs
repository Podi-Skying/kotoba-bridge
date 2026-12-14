// Converts human recordings in recordings/ into clips the app plays.
//
//   node scripts/import-recordings.mjs
//
// Each file must be named after a clip id from docs/recording-sheet.md, e.g.
// recordings/L05-W01.m4a, or recordings/L05-W01-slow.m4a for a slow version.
// Needs ffmpeg (brew install ffmpeg). Trims silence, normalises loudness,
// writes mono 64 kbps mp3 to public/audio/zh/ and marks the clip "human".
// When there is no slow recording, the slow clip is made from the normal one
// so both speeds use the same voice.
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, readdirSync } from 'node:fs'
import { extname, join } from 'node:path'
import { CLIP_DIR, RECORDINGS_DIR, allItems, clipPath, readManifest, slowClipId, writeManifest } from './audio-lib.mjs'

const AUDIO = new Set(['.m4a', '.wav', '.mp3', '.aac', '.caf', '.ogg', '.webm', '.aiff'])
const TRIM = 'silenceremove=start_periods=1:start_threshold=-45dB:start_silence=0.15'
const CLEAN = `${TRIM},areverse,${TRIM},areverse,loudnorm=I=-16:TP=-1.5:LRA=11`

if (!existsSync(RECORDINGS_DIR)) {
  console.error('No recordings/ folder. Create it and put the recorded files in it.')
  process.exit(1)
}

const ids = new Set(allItems().map((i) => i.id))
const files = new Map()
for (const f of readdirSync(RECORDINGS_DIR)) {
  const ext = extname(f).toLowerCase()
  if (!AUDIO.has(ext)) continue
  files.set(f.slice(0, -ext.length), join(RECORDINGS_DIR, f))
}

function convert(input, clipId, extraFilter = '') {
  const filter = extraFilter ? `${CLEAN},${extraFilter}` : CLEAN
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', input, '-af', filter, '-ac', '1', '-ar', '24000', '-b:a', '64k', clipPath(clipId)])
}

mkdirSync(CLIP_DIR, { recursive: true })
const manifest = readManifest()
let imported = 0
const unknown = []
for (const [name, path] of files) {
  if (name.endsWith('-slow')) continue
  if (!ids.has(name)) {
    unknown.push(name)
    continue
  }
  convert(path, name)
  manifest.clips[name] = { source: 'human' }
  const slowId = slowClipId(name)
  const slowFile = files.get(slowId)
  if (slowFile) convert(slowFile, slowId)
  else convert(path, slowId, 'atempo=0.75')
  manifest.clips[slowId] = { source: 'human' }
  imported++
  console.log(`${name}${slowFile ? ' (+ slow recording)' : ' (+ slow made from it)'}`)
}
for (const [name] of files) {
  if (name.endsWith('-slow') && !files.has(name.slice(0, -5)) && !unknown.includes(name)) unknown.push(name)
}
writeManifest(manifest)
console.log(`Imported ${imported} recordings.`)
if (unknown.length) console.warn(`Skipped (name is not a clip id, or a slow file without its normal file): ${unknown.join(', ')}`)
