// そら先生's voice pack: a young tomcat with a little boy's voice.
//
//   node scripts/gen-sora-voice.mjs                 make missing clips
//   node scripts/gen-sora-voice.mjs --force         make them all again
//   node scripts/gen-sora-voice.mjs --try DIR       make one test line with each
//                                                   candidate setting in DIR, and
//                                                   check each with speech recognition
//
// The lines come from src/core/soraVoice.ts. To change his voice, change
// VOICE below (an Azure ja-JP voice, plus pitch and rate) and run with
// --force. No real person's or known character's voice is used or imitated:
// it is a stock Azure voice, raised in pitch.
//
// Azure needs AZURE_SPEECH_KEY and AZURE_SPEECH_REGION (environment or
// .env.local, git-ignored).
import { existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { ROOT, loadEnvLocal } from './audio-lib.mjs'
import { SORA_VOICE } from '../src/core/soraVoice.ts'

/** The voice in the app. */
// Mayu (an animated, bright young voice) lowered in pitch lands in a young
// boy's range (about 230 Hz), like a boy's part in an anime. Raised male
// voices (Keita, Daichi +50%) stayed near 180-195 Hz and sound pitched-up.
export const VOICE = { name: 'ja-JP-MayuNeural', pitch: '-14%', rate: '+4%' }

/** Settings compared with --try. */
const CANDIDATES = [
  { name: 'ja-JP-KeitaNeural', pitch: '+50%', rate: '+6%' },
  { name: 'ja-JP-DaichiNeural', pitch: '+50%', rate: '+8%' },
  { name: 'ja-JP-AoiNeural', pitch: '-8%', rate: '+4%' },
  { name: 'ja-JP-MayuNeural', pitch: '-12%', rate: '+4%' },
]

const args = process.argv.slice(2)
const force = args.includes('--force')
const tryAt = args.indexOf('--try')
loadEnvLocal()
const key = process.env.AZURE_SPEECH_KEY
const region = process.env.AZURE_SPEECH_REGION
if (!key || !region) {
  console.error('AZURE_SPEECH_KEY and AZURE_SPEECH_REGION are not set.')
  process.exit(1)
}

const escapeXml = (s) => s.replace(/[<>&'"]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', "'": '&apos;', '"': '&quot;' })[c])

async function synthesize(text, voice, format = 'audio-24khz-48kbitrate-mono-mp3') {
  const ssml =
    `<speak version="1.0" xmlns="http://www.w3.org/2001/10/synthesis" xml:lang="ja-JP">` +
    `<voice name="${voice.name}"><prosody pitch="${voice.pitch}" rate="${voice.rate}">${escapeXml(text)}</prosody></voice></speak>`
  const res = await fetch(`https://${region}.tts.speech.microsoft.com/cognitiveservices/v1`, {
    method: 'POST',
    headers: { 'Ocp-Apim-Subscription-Key': key, 'Content-Type': 'application/ssml+xml', 'X-Microsoft-OutputFormat': format, 'User-Agent': 'kotoba-bridge-gen-sora' },
    body: ssml,
  })
  if (!res.ok) throw new Error(`Azure TTS ${res.status}: ${await res.text()}`)
  return Buffer.from(await res.arrayBuffer())
}

/** What Azure speech recognition hears in a WAV clip. */
async function recognize(wav) {
  const res = await fetch(`https://${region}.stt.speech.microsoft.com/speech/recognition/conversation/cognitiveservices/v1?language=ja-JP`, {
    method: 'POST',
    headers: { 'Ocp-Apim-Subscription-Key': key, 'Content-Type': 'audio/wav; codecs=audio/pcm; samplerate=16000', Accept: 'application/json' },
    body: wav,
  })
  if (!res.ok) throw new Error(`Azure STT ${res.status}: ${await res.text()}`)
  const j = await res.json()
  return j.DisplayText ?? ''
}

const spoken = (l) => l.say ?? l.text

if (tryAt >= 0) {
  const dir = args[tryAt + 1]
  mkdirSync(dir, { recursive: true })
  const sample = SORA_VOICE.find((l) => l.id === 'greet-2')
  for (const [i, v] of CANDIDATES.entries()) {
    const mp3 = await synthesize(spoken(sample), v)
    writeFileSync(join(dir, `candidate-${i + 1}.mp3`), mp3)
    const heard = await recognize(await synthesize(spoken(sample), v, 'riff-16khz-16bit-mono-pcm'))
    console.log(`candidate ${i + 1} ${v.name} pitch ${v.pitch} rate ${v.rate}: ${mp3.length} bytes, heard 「${heard}」`)
  }
  process.exit(0)
}

const out = join(ROOT, 'public/audio/sora')
mkdirSync(out, { recursive: true })
const manifest = { version: 1, voice: VOICE, clips: {} }
let made = 0
for (const line of SORA_VOICE) {
  const file = join(out, `${line.id}.mp3`)
  if (force || !existsSync(file)) {
    writeFileSync(file, await synthesize(spoken(line), VOICE))
    const heard = await recognize(await synthesize(spoken(line), VOICE, 'riff-16khz-16bit-mono-pcm'))
    console.log(`${line.id}: heard 「${heard}」`)
    made++
  }
  manifest.clips[line.id] = { source: 'tts', text: line.text }
}
writeFileSync(join(out, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n')
console.log(`${made} clip(s) made, ${SORA_VOICE.length} in the pack (${VOICE.name}, pitch ${VOICE.pitch}, rate ${VOICE.rate}).`)
