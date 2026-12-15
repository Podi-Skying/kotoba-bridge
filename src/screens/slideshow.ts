// 自動再生: the word cards play by themselves. Passive listening only:
// nothing here changes Leitner boxes or writes review logs.

import type { App } from '../app'
import { hanzi, wordById, type Word } from '../core/content'
import {
  parsePrefs,
  playlist,
  SlideshowRunner,
  wordsInRange,
  type RunnerState,
  type SlideFace,
  type SlideshowPrefs,
  type Step,
} from '../core/slideshow'
import { studyCards, allLogs } from '../store'
import { h, icons, svg } from '../ui/dom'
import { chineseFace, japaneseFace, listRow, listSection, paperCard, rubyText, segmented, toggle, topBar } from '../ui/components'
import { enterFrom, horizontalPager, reducedMotion, spring } from '../ui/motion'
import { clipUrl, playSpeech, stopSpeech } from '../ui/speech'
import { canBuildTrack, TrackPlayer } from '../ui/trackPlayer'
import { inlineRecorder } from '../ui/recordPanel'
import { stopActiveRecording } from '../recordings/recorder'
import { wordClipId } from '../core/audio'
import { soraImage } from '../ui/sora'

const PREFS_KEY = 'kb-slideshow'

function loadPrefs(): SlideshowPrefs {
  try {
    return parsePrefs(JSON.parse(localStorage.getItem(PREFS_KEY) ?? 'null'))
  } catch {
    return parsePrefs(null)
  }
}

function savePrefs(p: SlideshowPrefs) {
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify(p))
  } catch {
    // Private mode: prefs last for this visit only.
  }
}

const FACE_LABEL: Record<SlideFace, string> = { 'word-zh': '単語', 'word-ja': '意味', 'ex-zh': '例文', 'ex-ja': '例文の意味' }

/** What the screen drives: the background-safe file player, or the clip-by-clip runner. */
type Player = Pick<SlideshowRunner, 'play' | 'pause' | 'toggle' | 'next' | 'prev' | 'prevWord' | 'seek' | 'showCurrent' | 'stop'> & { readonly state: RunnerState }

// Only one player at a time; a new screen (or leaving) ends the old one.
let cleanup: (() => void) | null = null

export async function slideshowScreen(app: App): Promise<HTMLElement> {
  cleanup?.()
  const { lesson, settings } = app
  const prefs = loadPrefs()
  const [cards, logs] = await Promise.all([studyCards(), allLogs()])

  const root = h('main', { class: 'screen slideshow' })
  const settingsBtn = h(
    'button',
    { class: 'icon-btn plain nav-gear', 'aria-label': '再生の設定', 'data-testid': 'ss-settings', onclick: () => openSheet() },
    svg(icons.sliders),
  )
  const bar = topBar({ title: '自動再生', back: { label: '単語リスト', onClick: () => app.go('words') }, trailing: settingsBtn })

  const label = h('span', { class: 'ss-label', 'data-testid': 'ss-face' })
  const counter = h('span', { class: 'ss-counter', 'data-testid': 'ss-counter' })
  const context = h('div', { class: 'ss-context', 'aria-hidden': 'true' })
  const card = paperCard('none', { class: 'ss-card', 'data-testid': 'ss-card' })
  const cardWrap = h('div', { class: 'ss-card-wrap' }, card)
  const stage = h('div', { class: 'ss-stage', 'aria-live': 'polite' }, h('div', { class: 'ss-meta' }, label, counter), context, cardWrap)

  const ctrl = (icon: keyof typeof icons, aria: string, testId: string, onclick: () => void, cls = '') =>
    h('button', { class: `ss-btn ${cls}`.trim(), 'aria-label': aria, 'data-testid': testId, onclick }, svg(icons[icon]))
  const shuffleBtn = ctrl('shuffle', 'シャッフル', 'ss-shuffle', () => setPrefs({ shuffle: !prefs.shuffle }), 'small')
  const prevBtn = ctrl('prev', '前の単語', 'ss-prev', () => runner?.prev())
  const playBtn = ctrl('play', '再生', 'ss-play', () => runner?.toggle(), 'main')
  const nextBtn = ctrl('next', '次の単語', 'ss-next', () => runner?.next())
  const optionsBtn = ctrl('sliders', '再生の設定', 'ss-options', () => openSheet(), 'small')
  const controls = h('div', { class: 'ss-controls' }, shuffleBtn, prevBtn, playBtn, nextBtn, optionsBtn)
  const ended = h('p', { class: 'ss-ended', 'data-testid': 'ss-ended', hidden: true })
  const loopBtn = h(
    'button',
    {
      class: 'btn secondary ss-pill ss-loop',
      'data-testid': 'ss-loop',
      'aria-pressed': String(prefs.loop),
      'aria-label': `くりかえし ${prefs.loop ? 'オン' : 'オフ'}`,
      onclick: () => {
        prefs.loop = !prefs.loop
        savePrefs(prefs)
        drawLoop()
      },
    },
    svg(icons.repeat),
    h('span', {}, 'くりかえし'),
  )
  function drawLoop() {
    loopBtn.setAttribute('aria-pressed', String(prefs.loop))
    loopBtn.setAttribute('aria-label', `くりかえし ${prefs.loop ? 'オン' : 'オフ'}`)
    loopBtn.classList.toggle('on', prefs.loop)
  }
  drawLoop()
  // 録音: pauses and opens the recorder right under the card (no sheet).
  const recArea = h('div', { class: 'ss-rec', 'data-testid': 'ss-rec', hidden: true })
  let recWord = ''
  let recChanged = false
  const recordBtn = h(
    'button',
    {
      class: 'btn secondary ss-pill ss-record',
      'data-testid': 'ss-record',
      'aria-expanded': 'false',
      'aria-controls': 'ss-rec',
      'aria-label': 'この単語を録音する（再生は止まります）',
      onclick: () => (recArea.hidden ? openRec() : closeRec()),
    },
    svg(icons.mic),
    h('span', {}, '録音'),
  )
  recArea.id = 'ss-rec'
  function openRec() {
    const w = words[runner?.state.wordIndex ?? 0]
    if (!w) return
    runner?.pause()
    recWord = w.id
    recChanged = false
    const changed = () => (recChanged = true)
    recArea.replaceChildren(
      h('p', { class: 'ss-rec-title' }, `「${hanzi(w, settings.script)}」を録音`),
      inlineRecorder(w.id, 'word', changed, true),
      w.example ? inlineRecorder(w.id, 'sentence', changed, true) : '',
    )
    recArea.hidden = false
    recordBtn.setAttribute('aria-expanded', 'true')
    recordBtn.classList.add('on')
    if (!reducedMotion()) recArea.animate([{ opacity: 0, transform: 'translateY(-8px)' }, { opacity: 1, transform: 'none' }], { duration: 220, easing: 'cubic-bezier(.2,.9,.3,1)' })
  }
  function closeRec() {
    if (recArea.hidden) return
    stopActiveRecording()
    recArea.hidden = true
    recArea.replaceChildren()
    recordBtn.setAttribute('aria-expanded', 'false')
    recordBtn.classList.remove('on')
    // A new own voice: rebuild so the file uses it.
    if (recChanged) build(recWord)
  }
  const preparing = h('p', { class: 'ss-preparing', 'data-testid': 'ss-preparing', role: 'status', hidden: true }, 'じゅんびちゅう…')
  const note = h('p', { class: 'ss-note', 'data-testid': 'ss-note' }, '聞き流しは復習にはカウントされません')
  const body = h('div', { class: 'body' })
  root.append(bar.el, body)

  let runner: Player | null = null
  let track: TrackPlayer | null = null
  let words: Word[] = []
  let shownFace: SlideFace | null = null
  let shownWord = ''

  // ---------------------------------------------------------------- card

  function faceContent(word: Word, face: SlideFace): HTMLElement {
    const ex = word.example
    switch (face) {
      case 'word-zh':
        return chineseFace(word, settings.script, prefs.pinyin)
      case 'word-ja':
        return japaneseFace(word.ja)
      case 'ex-zh':
        return h('div', { class: 'ss-sentence' }, ex ? rubyText(ex, settings.script, '', prefs.pinyin) : null)
      case 'ex-ja':
        return h('div', { class: 'ss-sentence ja', lang: 'ja' }, ex?.ja ?? '')
    }
  }

  const isPair = (a: SlideFace | null, b: SlideFace) =>
    (a === 'word-zh' && b === 'word-ja') || (a === 'word-ja' && b === 'word-zh') || (a === 'ex-zh' && b === 'ex-ja') || (a === 'ex-ja' && b === 'ex-zh')

  function show(step: Step, index: number, dir: 1 | -1 | 0) {
    const word = words[index]
    if (!recArea.hidden && word.id !== recWord) closeRec()
    const sameWord = word.id === shownWord
    const swap = () => {
      card.replaceChildren(faceContent(word, step.face))
      card.dataset.face = step.face
      card.classList.toggle('sentence', step.face.startsWith('ex'))
    }
    label.textContent = FACE_LABEL[step.face]
    counter.textContent = `${index + 1} / ${words.length}`
    bar.setProgress(index + 1, words.length)
    context.replaceChildren(
      step.face.startsWith('ex') ? h('span', {}, h('b', { lang: settings.script === 'simplified' ? 'zh-Hans' : 'zh-Hant' }, hanzi(word, settings.script)), `　${word.ja}`) : '',
    )
    if (!sameWord || dir !== 0 || shownFace === null) {
      cardWrap.style.transform = ''
      swap()
      if (shownFace !== null) enterFrom(cardWrap, dir === -1 ? -1 : 1)
    } else if (shownFace === step.face) {
      // Same step again (play after pause): nothing to animate.
    } else if (isPair(shownFace, step.face)) flip(swap)
    else rise(swap)
    shownFace = step.face
    shownWord = word.id
    mediaMetadata(word)
  }

  /** Turns the card over: the meaning is on its back. */
  function flip(swap: () => void) {
    if (reducedMotion()) {
      swap()
      card.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 180, easing: 'ease-out' })
      return
    }
    const out = card.animate([{ transform: 'rotateY(0deg)' }, { transform: 'rotateY(90deg)' }], { duration: 150, easing: 'cubic-bezier(.4,0,1,1)' })
    out.onfinish = () => {
      swap()
      card.animate([{ transform: 'rotateY(-90deg)' }, { transform: 'rotateY(0deg)' }], { duration: 220, easing: 'cubic-bezier(.2,.8,.3,1)' })
    }
  }

  /** From the word to its example: the next card comes up from below. */
  function rise(swap: () => void) {
    swap()
    card.animate(
      reducedMotion()
        ? [{ opacity: 0 }, { opacity: 1 }]
        : [
            { opacity: 0, transform: 'translateY(24px)' },
            { opacity: 1, transform: 'translateY(0)' },
          ],
      { duration: 240, easing: 'cubic-bezier(.2,.8,.3,1)' },
    )
  }

  // Swipe the card: left = next word, right = previous word.
  horizontalPager(cardWrap, {
    canGo: (d) => (runner ? (d === 1 ? runner.state.wordIndex + 1 < words.length : runner.state.wordIndex > 0) : false),
    apply: (dx) => (cardWrap.style.transform = dx ? `translate3d(${dx}px,0,0)` : ''),
    onCommit: (d, v) => {
      const from = parseFloat(cardWrap.style.transform.replace(/[^-\d.,]/g, '').split(',')[0]) || 0
      spring(from, -d * innerWidth, {
        velocity: v,
        response: 0.25,
        onUpdate: (x) => (cardWrap.style.transform = `translate3d(${x}px,0,0)`),
        onComplete: () => (d === 1 ? runner?.next() : runner?.prevWord()),
      })
    },
  })

  // ---------------------------------------------------------------- state

  function onState(s: RunnerState & { preparing?: boolean }) {
    preparing.hidden = !s.preparing
    // Playing again closes the recorder.
    if (s.playing && !recArea.hidden) closeRec()
    playBtn.replaceChildren(svg(s.playing ? icons.pause : icons.play))
    playBtn.setAttribute('aria-label', s.playing ? '一時停止' : '再生')
    playBtn.dataset.playing = String(s.playing)
    prevBtn.disabled = s.wordIndex === 0 && s.stepIndex === 0
    nextBtn.disabled = s.wordIndex + 1 >= s.total
    ended.hidden = !s.ended
    ended.textContent = s.ended === 'sleep' ? 'タイマーで止まりました。おつかれさま。' : s.ended === 'done' ? '最後まで再生しました。' : ''
    if (s.playing && document.visibilityState === 'visible') void keepAwake()
    else void releaseAwake()
    if ('mediaSession' in navigator) navigator.mediaSession.playbackState = s.playing ? 'playing' : 'paused'
  }

  function build(startWordId?: string) {
    runner?.stop()
    track?.audio.remove()
    track = null
    const ids = playlist(wordsInRange(lesson, cards, logs, prefs.range, new Date()), prefs.shuffle)
    words = ids.map((id) => wordById(lesson, id))
    shuffleBtn.setAttribute('aria-pressed', String(prefs.shuffle))
    shuffleBtn.classList.toggle('on', prefs.shuffle)
    shownFace = null
    shownWord = ''
    if (!words.length) {
      runner = null
      bar.setProgress(0, 0)
      body.replaceChildren(
        h(
          'div',
          { class: 'ss-empty', 'data-testid': 'ss-empty' },
          soraImage('think', { size: 'md' }),
          h('p', {}, 'この範囲の単語はまだありません。'),
          h('button', { class: 'btn secondary', onclick: () => openSheet() }, '範囲を変える'),
        ),
      )
      return
    }
    const start = startWordId ? words.findIndex((w) => w.id === startWordId) : -1
    // One continuous file keeps playing in the background; it needs every word's clips.
    const fileMode = canBuildTrack() && words.every((w) => clipUrl(wordClipId(w.id)))
    if (fileMode) {
      const t = new TrackPlayer(words, prefs, { show, onState, onPosition })
      // くりかえし with シャッフル: a new order each round.
      t.nextRound = () => {
        if (prefs.shuffle) words = playlist(words.map((w) => w.id), true).map((id) => wordById(lesson, id))
        return words
      }
      track = t
      runner = t
      root.append(t.audio)
      // No decoder or clips not reachable: fall back to clip-by-clip playback.
      void t.firstChunk().then((ok) => {
        if (ok || runner !== t) return
        const at = t.state.wordIndex
        t.stop()
        t.audio.remove()
        track = null
        useRunner(at)
      })
    } else {
      useRunner(-1)
    }
    // Keep the learner's place after changing a setting.
    if (start > 0) runner!.seek(start)
    body.replaceChildren(stage, recArea, controls, h('div', { class: 'ss-pills' }, loopBtn, recordBtn), preparing, ended, note)
    note.textContent = fileMode ? '聞き流しは復習にはカウントされません。ほかのアプリに切りかえても、画面をロックしても再生が続きます。' : '聞き流しは復習にはカウントされません'
    runner!.showCurrent()
    onState(runner!.state)
  }

  function useRunner(at: number) {
    const r = new SlideshowRunner(words, prefs, {
      show,
      play: (cue) => playSpeech(cue.text, { id: cue.clipId, slow: cue.slow, lang: cue.lang }),
      cancel: stopSpeech,
      wait: (ms) => new Promise((res) => setTimeout(res, ms)),
      now: () => Date.now(),
      onState,
    })
    runner = r
    if (at > 0) r.seek(at)
    if (at >= 0) {
      note.textContent = '聞き流しは復習にはカウントされません'
      onState(r.state)
    }
  }

  function onPosition(position: number, duration: number) {
    if (!('mediaSession' in navigator) || !navigator.mediaSession.setPositionState || !(duration > 0)) return
    try {
      navigator.mediaSession.setPositionState({ duration, position: Math.min(position, duration), playbackRate: 1 })
    } catch {
      // Not supported here.
    }
  }

  function setPrefs(patch: Partial<SlideshowPrefs>) {
    const current = runner ? words[runner.state.wordIndex]?.id : undefined
    Object.assign(prefs, patch)
    savePrefs(prefs)
    build(patch.shuffle !== undefined || patch.range !== undefined ? undefined : current)
  }

  // ---------------------------------------------------------------- sheet

  function openSheet() {
    runner?.pause()
    const row = (title: string, control: Node) => h('div', { class: 'list-row control stacked' }, h('span', { class: 'list-label' }, title), control)
    const sheet = h(
      'div',
      { class: 'sheet', role: 'dialog', 'aria-modal': 'true', 'aria-label': '再生の設定', 'data-testid': 'ss-sheet' },
      h('div', { class: 'sheet-grabber', 'aria-hidden': 'true' }),
      h(
        'div',
        { class: 'sheet-head' },
        h('h2', {}, '再生の設定'),
        h('button', { class: 'btn plain sheet-done', 'data-testid': 'ss-done', onclick: () => close() }, '完了'),
      ),
      listSection('順番', [
        row(
          '最初に出すのは',
          segmented('最初に出すのは', [
            { value: 'zhToJa', label: '中国語 → 日本語', testId: 'ss-dir-zh' },
            { value: 'jaToZh', label: '日本語 → 中国語', testId: 'ss-dir-ja' },
          ], prefs.direction, (v) => setPrefs({ direction: v })),
        ),
        listRow('シャッフル', toggle('シャッフル', prefs.shuffle, (on) => setPrefs({ shuffle: on }), 'ss-shuffle-toggle')),
      ]),
      listSection('範囲', [
        row(
          '再生する単語',
          segmented('再生する単語', [
            { value: 'all', label: 'すべて', testId: 'ss-range-all' },
            { value: 'new', label: '新語', testId: 'ss-range-new' },
            { value: 'due', label: '復習', testId: 'ss-range-due' },
            { value: 'wrong', label: 'まちがい', testId: 'ss-range-wrong' },
          ], prefs.range, (v) => setPrefs({ range: v })),
        ),
      ], '「新語」は今日はじめて覚えた単語、「まちがい」は最近7日間にまちがえた単語です。'),
      listSection('音声', [
        row(
          'つぎまでの間（声に出して練習する時間）',
          segmented('つぎまでの間', ([1, 2, 3, 5] as const).map((n) => ({ value: String(n), label: `${n}秒`, testId: `ss-pause-${n}` })), String(prefs.pause), (v) =>
            setPrefs({ pause: Number(v) as SlideshowPrefs['pause'] }),
          ),
        ),
        listRow('中国語をゆっくりもう一度', toggle('中国語をゆっくりもう一度', prefs.slowRepeat, (on) => setPrefs({ slowRepeat: on }), 'ss-slow')),
        row(
          'くり返し（1語あたり）',
          segmented('くり返し', ([1, 2, 3] as const).map((n) => ({ value: String(n), label: `${n}回`, testId: `ss-repeat-${n}` })), String(prefs.repeat), (v) =>
            setPrefs({ repeat: Number(v) as SlideshowPrefs['repeat'] }),
          ),
        ),
        listRow('ピンイン', toggle('ピンイン', prefs.pinyin, (on) => setPrefs({ pinyin: on }), 'ss-pinyin')),
      ]),
      listSection('タイマー', [
        row(
          '自動で止める',
          segmented('自動で止める', ([0, 5, 10, 15] as const).map((n) => ({ value: String(n), label: n ? `${n}分` : 'オフ', testId: `ss-sleep-${n}` })), String(prefs.sleep), (v) =>
            setPrefs({ sleep: Number(v) as SlideshowPrefs['sleep'] }),
          ),
        ),
      ]),
    )
    const backdrop = h('div', { class: 'sheet-backdrop', onclick: () => close() })
    const layer = h('div', { class: 'sheet-layer' }, backdrop, sheet)
    root.append(layer)
    const still = reducedMotion()
    backdrop.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 200, easing: 'ease-out' })
    if (still) sheet.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 180 })
    else spring(sheet.getBoundingClientRect().height || 500, 0, { damping: 1, response: 0.32, onUpdate: (y) => (sheet.style.transform = `translateY(${y}px)`) })
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && close()
    document.addEventListener('keydown', onKey)
    function close() {
      document.removeEventListener('keydown', onKey)
      const done = () => layer.remove()
      backdrop.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 180, easing: 'ease-in' })
      if (still) sheet.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 160 }).onfinish = done
      else spring(0, sheet.getBoundingClientRect().height || 500, { damping: 1, response: 0.28, onUpdate: (y) => (sheet.style.transform = `translateY(${y}px)`), onComplete: done })
    }
  }

  // ---------------------------------------------------------------- system

  let wakeLock: WakeLockSentinel | null = null
  async function keepAwake() {
    try {
      if (!wakeLock && 'wakeLock' in navigator) {
        wakeLock = await navigator.wakeLock.request('screen')
        wakeLock.addEventListener('release', () => (wakeLock = null))
      }
    } catch {
      // Not allowed now (low battery, background): the screen may sleep.
    }
  }
  async function releaseAwake() {
    const w = wakeLock
    wakeLock = null
    await w?.release().catch(() => {})
  }

  function mediaMetadata(word: Word) {
    if (!('mediaSession' in navigator) || typeof MediaMetadata === 'undefined') return
    navigator.mediaSession.metadata = new MediaMetadata({
      title: `${hanzi(word, settings.script)}　${word.ja}`,
      artist: 'そら先生',
      album: 'ことばブリッジ',
      artwork: [{ src: `${import.meta.env.BASE_URL}icon-512.png`, sizes: '512x512', type: 'image/png' }],
    })
  }
  const actions: [MediaSessionAction, () => void][] = [
    ['play', () => runner?.play()],
    ['pause', () => runner?.pause()],
    ['nexttrack', () => runner?.next()],
    ['previoustrack', () => runner?.prev()],
    ['seekto', ((d: MediaSessionActionDetails) => d.seekTime != null && track?.seekTo(d.seekTime)) as unknown as () => void],
    ['seekbackward', () => track?.seekTo(track.audio.currentTime - 10)],
    ['seekforward', () => track?.seekTo(track.audio.currentTime + 10)],
  ]
  for (const [a, fn] of actions) {
    try {
      navigator.mediaSession?.setActionHandler(a, fn)
    } catch {
      // Action not supported here.
    }
  }

  // The file player keeps going in the background (only the screen lock is
  // let go). The clip-by-clip runner relies on timers that iOS stops there,
  // so it pauses cleanly instead of half-playing.
  const onVisibility = () => {
    if (document.visibilityState === 'hidden') {
      if (track) void releaseAwake()
      else runner?.pause()
    } else if (runner?.state.playing) void keepAwake()
  }
  document.addEventListener('visibilitychange', onVisibility)
  const onLeave = () => {
    if (!location.hash.startsWith('#/slideshow')) cleanup?.()
  }
  window.addEventListener('hashchange', onLeave)
  cleanup = () => {
    cleanup = null
    runner?.stop()
    track?.audio.remove()
    stopSpeech()
    void releaseAwake()
    document.removeEventListener('visibilitychange', onVisibility)
    window.removeEventListener('hashchange', onLeave)
    if ('mediaSession' in navigator) {
      navigator.mediaSession.metadata = null
      for (const [a] of actions) {
        try {
          navigator.mediaSession.setActionHandler(a, null)
        } catch {
          // ignore
        }
      }
    }
  }

  build()
  return root
}
