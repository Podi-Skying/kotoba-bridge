import { h, icons, svg, type Child } from './dom'
import { speak } from './speech'
import { hanzi, rubyPairs, type Example, type Script, type Word } from '../core/content'
import { exampleClipId, wordClipId } from '../core/audio'
import type { SkillType } from '../core/practice'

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
    rubyPairs(item, script).map(([ch, py]) =>
      h(
        'span',
        { class: py ? 'rc' : 'rc punct', 'aria-hidden': 'true' },
        h('span', { class: 'rp', lang: 'zh-Latn-pinyin' }, py || '\u00a0'),
        h('span', { class: 'rh' }, ch),
      ),
    ),
  )
}

export function chineseFace(word: Word, script: Script, showPinyin = true) {
  return h(
    'div',
    { class: 'face zh' },
    rubyText(word, script, `hanzi len-${Math.min([...hanzi(word, script)].length, 5)}`, showPinyin),
  )
}

export function japaneseFace(text: string) {
  return h('div', { class: 'face ja', lang: 'ja' }, text)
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
  return h(
    'button',
    {
      class: 'icon-btn tinted blue speak',
      'aria-label': label,
      'data-testid': 'speak',
      onclick: (e: Event) => {
        e.stopPropagation()
        speak(text, { id })
      },
    },
    svg(icons.speaker),
  )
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

export function speakControls(text: string, id: string, label: string, extra?: Node) {
  return h('div', { class: 'speak-row' }, slowButton(text, id), speakButton(text, id, label), extra ?? null)
}

/** The pair: 中文 on the left, 日本語 on the right, arrows between. */
/** extra: shown next to the speaker buttons (the 録音 button on study screens). */
export function pairCard(word: Word, script: Script, withSpeaker = true, extra?: Node) {
  return h(
    'div',
    { class: 'pair', 'data-testid': 'pair-card' },
    paperCard('left', { class: 'big' }, chineseFace(word, script), withSpeaker ? speakControls(word.simplified, wordClipId(word.id), '発音を聞く', extra) : null),
    arrowStrip(),
    paperCard('right', { class: 'big' }, japaneseFace(word.ja)),
  )
}

export function exampleSlip(ex: Example, script: Script, wordId: string, extra?: Node) {
  return paperCard(
    'none',
    { class: 'slip' },
    h(
      'div',
      { class: 'slip-head' },
      h('span', { class: 'slip-label' }, '例文'),
      speakControls(ex.simplified, exampleClipId(wordId), '例文を聞く', extra),
    ),
    h('div', { class: 'slip-zh' }, rubyText(ex, script, 'start')),
    h('div', { class: 'slip-ja', lang: 'ja' }, ex.ja),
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
