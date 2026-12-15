import { h, icons, svg, type Child } from './dom'
import { speak } from './speech'
import { hanzi, rubyPairs, type Example, type Script, type Word } from '../core/content'
import { exampleClipId, wordClipId } from '../core/audio'
import type { SkillType } from '../core/practice'
import { slotForClip, type VoiceChoice, type VoiceSlot } from '../core/voiceSource'
import { hasOwnVoice, onVoiceChange, setVoiceOverride, voiceDefault, voiceOverride } from '../recordings/voice'
import { reducedMotion } from './motion'

export type Hole = 'left' | 'right' | 'none'

/** Hand-made flash card: off-white paper, faint rules, punched hole with a ring. */
export function paperCard(hole: Hole, attrs: Record<string, unknown>, ...children: Child[]) {
  const cls = ['paper', hole !== 'none' ? `hole-${hole}` : '', String(attrs.class ?? '')].join(' ').trim()
  return h('div', { ...attrs, class: cls }, ...children)
}

/**
 * Hanzi with its pinyin: one column per character, the syllable centred
 * above it. Lines break only between columns. Screen readers get the
 * hanzi and the pinyin once, from the hidden text.
 */
export function rubyText(item: Pick<Example, 'simplified' | 'traditional' | 'py' | 'pinyin'>, script: Script, cls = '', showPinyin = true) {
  return h(
    'span',
    { class: `ruby ${showPinyin ? '' : 'py-hidden'} ${cls}`.trim(), lang: script === 'simplified' ? 'zh-Hans' : 'zh-Hant' },
    h('span', { class: 'visually-hidden' }, hanzi(item, script), h('span', { class: 'sr-py', lang: 'zh-Latn-pinyin' }, ` ${item.pinyin}`)),
    rubyGroups(rubyPairs(item, script)).map((g) =>
      h(
        'span',
        { class: 'rg', 'aria-hidden': 'true' },
        g.map(([ch, py]) =>
          h('span', { class: py ? 'rc' : 'rc punct' }, h('span', { class: 'rp', lang: 'zh-Latn-pinyin' }, py || '\u00a0'), h('span', { class: 'rh' }, ch)),
        ),
      ),
    ),
  )
}

const OPENING = new Set([...'「『（(“‘《〈【'])

/**
 * Columns that must stay on one line (kinsoku): closing punctuation such
 * as 。，、？！」 sticks to the character before it, opening brackets to
 * the character after them. Lines then break only between groups.
 */
export function rubyGroups<T extends [string, string]>(pairs: T[]): T[][] {
  const groups: T[][] = []
  let opening: T[] = []
  for (const p of pairs) {
    const punct = !p[1]
    if (punct && OPENING.has(p[0])) opening.push(p)
    else if (punct && !opening.length && groups.length) groups[groups.length - 1].push(p)
    else {
      groups.push([...opening, p])
      opening = []
    }
  }
  if (opening.length) groups.push(opening)
  return groups
}

export function chineseFace(word: Word, script: Script, showPinyin = true) {
  return h(
    'div',
    { class: 'face zh' },
    rubyText(word, script, `hanzi len-${Math.min([...hanzi(word, script)].length, 5)}`, showPinyin),
  )
}

export function japaneseFace(text: string) {
  const n = [...text].length
  // A katakana word (セントラルパーク) never breaks in the middle.
  // A very long one (インターナショナル・エアポート) may break, but only at its ・.
  // Brackets and closing marks stay glued to their katakana word, so
  // 「（」 never ends a line and 「）」 never starts one.
  const KANA = /([「『（(]?[\u30a0-\u30ffー・]{2,}[」』）)。、！？]*)/
  const parts = text.split(KANA).filter(Boolean)
  const kana = (p: string) =>
    p
      .split(/(?<=・)/)
      .map((piece) => ([...piece].length <= 12 ? h('span', { class: 'kana-word' }, piece) : piece))
  const children = parts.flatMap((p) => (new RegExp(`^${KANA.source}$`).test(p) ? kana(p) : [p]))
  // The longest unbreakable katakana run: the card shrinks it to fit.
  const longest = Math.max(0, ...children.map((c) => (typeof c === 'string' ? 0 : [...(c.textContent ?? '')].length)))
  const face = h('div', { class: `face ja ${n >= 12 ? 'xlong' : n >= 7 ? 'long' : ''}`.trim(), lang: 'ja' }, children)
  if (longest) face.style.setProperty('--kana-len', String(longest))
  return face
}

/** Red → over blue ←, on a white strip, like the paper-card method. */
export function arrowStrip(emphasize?: SkillType) {
  return h(
    'div',
    { class: 'arrows', 'aria-hidden': 'true' },
    h('span', { class: `arrow red ${emphasize === 'jaToZh' ? 'dim' : ''}` }, svg(icons.arrowRight)),
    h('span', { class: `arrow blue ${emphasize === 'zhToJa' ? 'dim' : ''}` }, svg(icons.arrowLeft)),
  )
}

export function directionBadge(skill: SkillType) {
  return h(
    'div',
    { class: `badge ${skill === 'zhToJa' ? 'red' : 'blue'}`, 'data-testid': 'test-direction' },
    svg(skill === 'zhToJa' ? icons.arrowRight : icons.arrowLeft),
    skill === 'zhToJa' ? '中国語 → 日本語' : '日本語 → 中国語',
  )
}

export function speakButton(text: string, id?: string, label = '発音を聞く') {
  let longPressed = false
  const b = h(
    'button',
    {
      class: 'icon-btn tinted blue speak',
      'aria-label': label,
      'data-testid': 'speak',
      onclick: (e: Event) => {
        e.stopPropagation()
        if (longPressed) return void (longPressed = false)
        speak(text, { id })
      },
    },
    svg(icons.speaker),
  )
  const slot = id ? slotForClip(id) : null
  if (!slot) return b
  // お手本の声 for this card: long-press (or right-click) the speaker.
  const mark = () => {
    const own = (voiceOverride(slot) ?? voiceDefault()) === 'own' && hasOwnVoice(slot)
    b.classList.toggle('own', own)
    b.setAttribute('aria-label', own ? `${label}（自分の声）` : label)
    b.setAttribute('aria-description', '長押しで お手本の声（AI／自分の声）を選べます')
  }
  mark()
  const off = onVoiceChange(() => (b.isConnected ? mark() : off()))
  let timer = 0
  const open = () => openVoiceMenu(b, slot, mark)
  b.addEventListener('pointerdown', (e) => {
    e.stopPropagation()
    longPressed = false
    clearTimeout(timer)
    timer = window.setTimeout(() => {
      // The finger is still down: its release must not also play.
      longPressed = true
      open()
    }, 500)
  })
  for (const ev of ['pointerup', 'pointercancel', 'pointerleave']) b.addEventListener(ev, () => clearTimeout(timer))
  b.addEventListener('contextmenu', (e) => {
    e.preventDefault()
    clearTimeout(timer)
    if (!document.querySelector('.voice-menu')) open()
  })
  return b
}

/** The small menu by the speaker: 「お手本：AI の声 / 自分の声」 for this card only. */
function openVoiceMenu(anchor: HTMLElement, slot: VoiceSlot, onPick: () => void) {
  document.querySelector('.voice-menu')?.remove()
  const current = voiceOverride(slot) ?? voiceDefault()
  const has = hasOwnVoice(slot)
  const item = (v: VoiceChoice, label: string, sub?: string) =>
    h(
      'button',
      {
        class: 'voice-item',
        role: 'menuitemradio',
        'aria-checked': String(current === v),
        'data-testid': `voice-${v}`,
        onclick: (e: Event) => {
          e.stopPropagation()
          setVoiceOverride(slot, v)
          onPick()
          close()
        },
      },
      h('span', { class: 'voice-check', 'aria-hidden': 'true' }, current === v ? svg(icons.check) : ''),
      h('span', {}, label, sub ? h('small', {}, sub) : ''),
    )
  const menu = h(
    'div',
    { class: 'voice-menu', role: 'menu', 'aria-label': 'お手本の声', 'data-testid': 'voice-menu' },
    h('p', { class: 'voice-title' }, 'お手本の声'),
    item('ai', 'AI の声'),
    item('own', '自分の声', has ? undefined : 'まだ録音がありません（AI の声で再生）'),
  )
  document.body.append(menu)
  const r = anchor.getBoundingClientRect()
  const w = menu.offsetWidth
  menu.style.left = `${Math.max(8, Math.min(innerWidth - w - 8, r.left + r.width / 2 - w / 2))}px`
  const below = r.bottom + 8 + menu.offsetHeight < innerHeight - 8
  menu.style.top = `${below ? r.bottom + 8 : Math.max(8, r.top - 8 - menu.offsetHeight)}px`
  menu.style.transformOrigin = below ? 'top center' : 'bottom center'
  if (!reducedMotion()) menu.animate([{ opacity: 0, transform: 'scale(0.9)' }, { opacity: 1, transform: 'scale(1)' }], { duration: 200, easing: 'cubic-bezier(.2,.9,.3,1)' })
  ;(menu.querySelector('[aria-checked="true"]') as HTMLElement | null)?.focus({ preventScroll: true })
  const outside = (e: Event) => {
    if (!menu.contains(e.target as Node)) close()
  }
  const key = (e: KeyboardEvent) => e.key === 'Escape' && close()
  setTimeout(() => document.addEventListener('pointerdown', outside, true), 0)
  document.addEventListener('keydown', key)
  window.addEventListener('hashchange', close, { once: true })
  function close() {
    menu.remove()
    document.removeEventListener('pointerdown', outside, true)
    document.removeEventListener('keydown', key)
    anchor.focus({ preventScroll: true })
  }
}

/** Plays the slow clip (or the device voice, slowed down). */
export function slowButton(text: string, id?: string, label = 'ゆっくり聞く') {
  return h(
    'button',
    {
      class: 'icon-btn tinted green speak slow',
      'aria-label': label,
      'data-testid': 'speak-slow',
      onclick: (e: Event) => {
        e.stopPropagation()
        speak(text, { id, slow: true })
      },
    },
    svg(icons.turtle),
  )
}

export function speakControls(text: string, id: string, label: string) {
  return h('div', { class: 'speak-row' }, slowButton(text, id), speakButton(text, id, label))
}

/** The pair: 中文 on the left, 日本語 on the right, arrows between. */
/** foot: a full-width row under both cards (the word's recorder). */
export function pairCard(word: Word, script: Script, withSpeaker = true, foot?: Node) {
  return h(
    'div',
    { class: `pair ${pairBalance(word, script)}`, 'data-testid': 'pair-card' },
    paperCard('left', { class: 'big' }, chineseFace(word, script), withSpeaker ? speakControls(word.simplified, wordClipId(word.id), '発音を聞く') : null),
    arrowStrip(),
    paperCard('right', { class: 'big' }, japaneseFace(word.ja)),
    foot ? h('div', { class: 'pair-foot' }, foot) : null,
  )
}

/** Gives the Japanese card more room when its meaning is long and the word is short. */
export function pairBalance(word: Word, script: Script) {
  const zh = [...hanzi(word, script)].length
  const ja = [...word.ja].length
  // Four or more hanzi with pinyin need the full width.
  if (zh >= 4 || (ja >= 7 && zh > 3)) return 'stack'
  if (ja >= 7) return 'ja-wide'
  return ''
}

export function exampleSlip(ex: Example, script: Script, wordId: string, foot?: Node) {
  return paperCard(
    'none',
    { class: 'slip' },
    h(
      'div',
      { class: 'slip-head' },
      h('span', { class: 'slip-label' }, '例文'),
      speakControls(ex.simplified, exampleClipId(wordId), '例文を聞く'),
    ),
    h('div', { class: 'slip-zh' }, rubyText(ex, script, 'start')),
    h('div', { class: 'slip-ja', lang: 'ja' }, ex.ja),
    foot ?? null,
  )
}

// ------------------------------------------------------------ navigation bar

export interface TopBarOptions {
  title?: string
  /** Top-left: chevron + where it goes, e.g. 「ホーム」. */
  back?: { label: string; onClick: () => void }
  /** Top-right gear to 設定, the same place on every screen. */
  onSettings?: () => void
  /** Replaces the gear (e.g. スキップ on the tour). */
  trailing?: Node
  /** Top-left when there is no back button (e.g. そら on the home screen). */
  leading?: Node
}

export interface TopBar {
  el: HTMLElement
  setTitle(title: string): void
  /** Lesson / review progress, e.g. 3 of 10. */
  setProgress(done: number, total: number): void
}

export function topBar(opts: TopBarOptions): TopBar {
  const title = h('div', { class: 'nav-title', role: 'heading', 'aria-level': '1' }, opts.title ?? '')
  const fill = h('span', { class: 'progress-fill' })
  // そら's paw walks along the bar as you go.
  const paw = h('span', { class: 'progress-paw', 'aria-hidden': 'true' }, svg(icons.pawFilled))
  const progress = h(
    'div',
    { class: 'progress', role: 'progressbar', 'aria-valuemin': '0', hidden: true },
    h('span', { class: 'progress-track' }, fill),
    paw,
  )
  const leading = opts.leading
    ? opts.leading
    : opts.back
    ? h(
        'button',
        { class: 'nav-back', 'data-testid': 'close', 'aria-label': `${opts.back.label}にもどる`, onclick: opts.back.onClick },
        svg(icons.back),
        h('span', {}, opts.back.label),
      )
    : h('span', { class: 'nav-spacer' })
  const trailing =
    opts.trailing ??
    (opts.onSettings
      ? h('button', { class: 'icon-btn plain nav-gear', 'aria-label': '設定', 'data-testid': 'settings', onclick: opts.onSettings }, svg(icons.gear))
      : h('span', { class: 'nav-spacer' }))
  const el = h('header', { class: 'navbar' }, h('div', { class: 'nav-row' }, leading, title, trailing), progress)
  return {
    el,
    setTitle(t) {
      title.textContent = t
    },
    setProgress(done, total) {
      progress.hidden = total <= 0
      progress.setAttribute('aria-valuemax', String(total))
      progress.setAttribute('aria-valuenow', String(done))
      progress.setAttribute('aria-label', `${done} / ${total}`)
      const p = total ? Math.min(1, done / total) : 0
      fill.style.transform = `scaleX(${p})`
      progress.style.setProperty('--p', String(p))
    },
  }
}

// ------------------------------------------------------------ buttons

export type ButtonTone = 'primary' | 'blue' | 'secondary' | 'plain' | 'destructive'

/** Text button. primary = filled red, blue = filled blue, secondary = paper, plain = text only. */
export function button(label: string | Node, onclick: () => void, attrs: Record<string, unknown> = {}) {
  const tone = (attrs.tone as ButtonTone | undefined) ?? 'primary'
  return h('button', { ...attrs, tone: undefined, class: `btn ${tone} ${String(attrs.class ?? '')}`.trim(), onclick }, label)
}

// ------------------------------------------------------------ grouped list (settings)

export function listSection(header: string | null, rows: Child[], footer?: Child) {
  return h(
    'section',
    { class: 'list-section' },
    header ? h('h2', { class: 'list-header' }, header) : null,
    h('div', { class: 'list' }, rows),
    footer ? h('div', { class: 'list-footer' }, footer) : null,
  )
}

/** One row: label on the left, an accessory (value, control, chevron) on the right. */
export function listRow(label: Child, accessory?: Child, attrs: Record<string, unknown> = {}) {
  const tappable = typeof attrs.onclick === 'function'
  return h(
    tappable ? 'button' : 'div',
    { ...attrs, class: `list-row ${tappable ? 'tappable' : ''} ${String(attrs.class ?? '')}`.trim() },
    h('span', { class: 'list-label' }, label),
    accessory ? h('span', { class: 'list-accessory' }, accessory) : null,
  )
}

export function chevron() {
  return h('span', { class: 'list-chevron', 'aria-hidden': 'true' }, svg(icons.chevron))
}

export function rowIcon(name: keyof typeof icons, tone: 'red' | 'blue' | 'green' | 'wood' | 'gold') {
  return h('span', { class: `row-icon ${tone}` }, svg(icons[name]))
}

/** iOS switch. */
export function toggle(label: string, on: boolean, onChange: (on: boolean) => void, testId?: string) {
  const el = h('button', { class: 'switch', role: 'switch', 'aria-checked': String(on), 'aria-label': label, 'data-testid': testId }, h('span', { class: 'knob' }))
  el.addEventListener('click', () => {
    on = !on
    el.setAttribute('aria-checked', String(on))
    onChange(on)
  })
  return el
}

export function segmented<T extends string>(label: string, options: { value: T; label: string; testId?: string }[], value: T, onChange: (v: T) => void) {
  const group = h('div', { class: 'segmented', role: 'radiogroup', 'aria-label': label })
  group.style.setProperty('--count', String(options.length))
  const thumb = h('span', { class: 'seg-thumb', 'aria-hidden': 'true' })
  const buttons = options.map((o) =>
    h(
      'button',
      {
        role: 'radio',
        'data-testid': o.testId,
        onclick: () => {
          if (o.value === value) return
          value = o.value
          sync()
          onChange(o.value)
        },
      },
      o.label,
    ),
  )
  function sync() {
    const i = options.findIndex((o) => o.value === value)
    thumb.style.transform = `translateX(${i * 100}%)`
    buttons.forEach((b, k) => {
      b.setAttribute('aria-checked', String(k === i))
      b.classList.toggle('on', k === i)
    })
  }
  group.append(thumb, ...buttons)
  sync()
  return group
}

export function stepper(label: string, value: number, min: number, max: number, format: (n: number) => string, onChange: (n: number) => void) {
  const out = h('span', { class: 'stepper-value', 'aria-live': 'polite', 'data-testid': 'daily-limit' }, format(value))
  const minus = h('button', { class: 'stepper-btn', 'aria-label': `${label}を減らす` }, '−')
  const plus = h('button', { class: 'stepper-btn', 'aria-label': `${label}を増やす` }, '＋')
  const sync = () => {
    out.textContent = format(value)
    minus.disabled = value <= min
    plus.disabled = value >= max
  }
  minus.addEventListener('click', () => {
    value = Math.max(min, value - 1)
    sync()
    onChange(value)
  })
  plus.addEventListener('click', () => {
    value = Math.min(max, value + 1)
    sync()
    onChange(value)
  })
  sync()
  return h('span', { class: 'stepper' }, out, h('span', { class: 'stepper-buttons' }, minus, h('span', { class: 'stepper-sep' }), plus))
}
