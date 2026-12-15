# そら先生's voice

そら先生 is a young tomcat with a little boy's voice. His lines live in
`src/core/soraVoice.ts` (text, pose, mood). The clips are made with Azure
text-to-speech by `scripts/gen-sora-voice.mjs` and saved to
`public/audio/sora/<id>.mp3` with a `manifest.json`.

The voice is a stock Azure voice (`ja-JP-MayuNeural`) with its pitch
lowered (-14%) and the rate a little faster (+4%). That lands around 200 to
230 Hz, a young boy's range, the way a boy's part is often voiced in
Japanese animation. Raised male voices (Keita, Daichi at +50%) stayed near
180 to 195 Hz and sound pitched-up. No real person's or known character's
voice is used or imitated.

## Change his voice

1. Edit `VOICE` at the top of `scripts/gen-sora-voice.mjs` (voice name,
   pitch, rate). `node scripts/gen-sora-voice.mjs --try <folder>` makes one
   test line with each setting in `CANDIDATES` and checks that speech
   recognition understands it.
2. Run `node scripts/gen-sora-voice.mjs --force` to remake all clips.

Recorded lines (a person's voice) can replace any clip: keep the same file
name (`greet-1.mp3`, ...), short mp3.

## When he speaks

Only when tapped, only with 設定 → 正解・不正解の音 on, never over a
recording, and never two clips at once (taps closer than 0.6 s are
ignored).
