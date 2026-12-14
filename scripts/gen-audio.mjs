// Generates natural-sounding pronunciation clips with a cloud TTS service.
//
//   node scripts/gen-audio.mjs            generate missing clips (normal + slow)
//   node scripts/gen-audio.mjs --dry-run  list what would be generated; no key needed
//   node scripts/gen-audio.mjs --force    regenerate TTS clips too
//   node scripts/gen-audio.mjs --only L05-W01,L05-W01-ex
//
// Azure needs AZURE_SPEECH_KEY and AZURE_SPEECH_REGION, from the environment
// or from .env.local (git-ignored). Clips recorded by a person
// (source "human" in the manifest) are never overwritten.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { CLIP_DIR, ROOT, allItems, clipPath, loadEnvLocal, readManifest, slowClipId, writeManifest } from './audio-lib.mjs'

const args = process.argv.slice(2)
const flag = (name) => args.includes(name)
const option = (name) => {
  const i = args.indexOf(name)
  return i >= 0 ? args[i + 1] : undefined
}
const dryRun = flag('--dry-run')
const force = flag('--force')
const only = option('--only')?.split(',')
const providerName = option('--provider') ?? 'azure'

const escapeXml = (s) => s.replace(/[<>&'"]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', "'": '&apos;', '"': '&quot;' })[c])

/**
 * A provider turns text (or an SSML fragment) into mp3 bytes.
 * @typedef {{ name: string, check(): string | null, synthesize(fragment: string, slow: boolean): Promise<Buffer> }} Provider
 */

/** @type {Record<string, () => Provider>} */
const providers = {
  azure: () => {
    const key = process.env.AZURE_SPEECH_KEY
    const region = process.env.AZURE_SPEECH_REGION
    const voice = process.env.AZURE_SPEECH_VOICE ?? 'zh-CN-XiaoxiaoNeural'
    return {
      name: `azure ${voice}`,
      check: () => (key && region ? null : 'AZURE_SPEECH_KEY and AZURE_SPEECH_REGION are not set (see README, "Pronunciation audio").'),
      async synthesize(fragment, slow) {
        // A slightly slower normal rate suits a beginner; slow is for shadowing.
        const ssml =
          `<speak version="1.0" xmlns="http://www.w3.org/2001/10/synthesis" xml:lang="zh-CN">` +
          `<voice name="${voice}"><prosody rate="${slow ? '-40%' : '-10%'}">${fragment}</prosody></voice></speak>`
        const res = await fetch(`https://${region}.tts.speech.microsoft.com/cognitiveservices/v1`, {
          method: 'POST',
          headers: {
            'Ocp-Apim-Subscription-Key': key,
            'Content-Type': 'application/ssml+xml',
            'X-Microsoft-OutputFormat': 'audio-24khz-48kbitrate-mono-mp3',
            'User-Agent': 'kotoba-bridge-gen-audio',
          },
          body: ssml,
        })
        if (!res.ok) throw new Error(`Azure TTS ${res.status}: ${await res.text()}`)
        return Buffer.from(await res.arrayBuffer())
      },
    }
  },
}

const makeProvider = providers[providerName]
if (!makeProvider) {
  console.error(`Unknown provider "${providerName}". Known: ${Object.keys(providers).join(', ')}`)
  process.exit(1)
}

loadEnvLocal()
const provider = makeProvider()
const overrides = JSON.parse(readFileSync(join(ROOT, 'scripts/audio-overrides.json'), 'utf8'))
const manifest = readManifest()

const jobs = []
for (const item of allItems()) {
  for (const slow of [false, true]) {
    const clipId = slow ? slowClipId(item.id) : item.id
    if (only && !only.includes(clipId) && !only.includes(item.id)) continue
    const info = manifest.clips[clipId]
    if (info?.source === 'human') continue
    if (info && existsSync(clipPath(clipId)) && !force) continue
    jobs.push({ clipId, slow, fragment: overrides[item.id] ?? escapeXml(item.text), text: item.text })
  }
}

if (jobs.length === 0) {
  console.log('All clips exist. Nothing to do.')
  process.exit(0)
}
if (dryRun) {
  for (const j of jobs) console.log(`${j.clipId}\t${j.text}`)
  console.log(`${jobs.length} clips would be generated with ${provider.name}.`)
  process.exit(0)
}
const problem = provider.check()
if (problem) {
  console.error(problem)
  process.exit(1)
}

mkdirSync(CLIP_DIR, { recursive: true })
let done = 0
for (const j of jobs) {
  const mp3 = await provider.synthesize(j.fragment, j.slow)
  writeFileSync(clipPath(j.clipId), mp3)
  manifest.clips[j.clipId] = { source: 'tts' }
  writeManifest(manifest) // save after each clip so an interrupted run keeps its work
  done++
  console.log(`${done}/${jobs.length} ${j.clipId} ${j.text} (${Math.round(mp3.length / 1024)} KB)`)
}
console.log(`Generated ${done} clips with ${provider.name}.`)
