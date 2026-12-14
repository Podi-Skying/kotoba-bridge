import { h, icons, svg, type Child } from './dom'
import { speak } from './speech'
import { hanzi, type Example, type Script, type Word } from '../core/content'
import { exampleClipId, wordClipId } from '../core/audio'
import type { SkillType } from '../core/practice'

export type Hole = 'left' | 'right' | 'none'

/** Hand-made flash card: off-white paper, faint rules, punched hole with a ring. */
export function paperCard(hole: Hole, attrs: Record<string, unknown>, ...children: Child[]) {
  const cls = ['paper', hole !== 'none' ? `hole-${hole}` : '', String(attrs.class ?? '')].join(' ').trim()
  return h('div', { ...attrs, class: cls }, ...children)
}

export function chineseFace(word: Word, script: Script, showPinyin = true) {
  return h(
    'div',
    { class: 'face zh' },
    showPinyin ? h('div', { class: 'pinyin', lang: 'zh-Latn-pinyin' }, word.pinyin) : null,
    h(
      'div',
      { class: `hanzi len-${Math.min([...hanzi(word, script)].length, 5)}`, lang: script === 'simplified' ? 'zh-Hans' : 'zh-Hant' },
      hanzi(word, script),
    ),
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
      class: 'speak',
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
      class: 'speak slow',
      'aria-label': label,
      'data-testid': 'speak-slow',
      onclick: (e: Event) => {
        e.stopPropagation()
        speak(text, { id, slow: true })
      },
    },
    h('span', { 'aria-hidden': 'true' }, '🐢'),
  )
}

export function speakControls(text: string, id: string, label: string) {
  return h('div', { class: 'speak-row' }, slowButton(text, id), speakButton(text, id, label))
}

/** The pair: 中文 on the left, 日本語 on the right, arrows between. */
export function pairCard(word: Word, script: Script, withSpeaker = true) {
  return h(
    'div',
    { class: 'pair', 'data-testid': 'pair-card' },
    paperCard('left', { class: 'big' }, chineseFace(word, script), withSpeaker ? speakControls(word.simplified, wordClipId(word.id), '発音を聞く') : null),
    arrowStrip(),
    paperCard('right', { class: 'big' }, japaneseFace(word.ja)),
  )
}

export function exampleSlip(ex: Example, script: Script, wordId: string) {
  return paperCard(
    'none',
    { class: 'slip' },
    h(
      'div',
      { class: 'slip-head' },
      h('span', { class: 'slip-label' }, '例文'),
      speakControls(ex.simplified, exampleClipId(wordId), '例文を聞く'),
    ),
    h('div', { class: 'slip-pinyin' }, ex.pinyin),
    h('div', { class: 'slip-zh', lang: script === 'simplified' ? 'zh-Hans' : 'zh-Hant' }, hanzi(ex, script)),
    h('div', { class: 'slip-ja', lang: 'ja' }, ex.ja),
  )
}

export function topBar(title: string, onClose: () => void, closeIcon: 'close' | 'back' = 'close') {
  return h(
    'header',
    { class: 'topbar' },
    h('button', { class: 'round', 'aria-label': closeIcon === 'close' ? '閉じる' : '戻る', 'data-testid': 'close', onclick: onClose }, svg(icons[closeIcon])),
    h('div', { class: 'topbar-title' }, title),
    h('span', { class: 'round spacer' }),
  )
}

export function button(label: string | Node, onclick: () => void, attrs: Record<string, unknown> = {}) {
  return h('button', { class: `btn ${attrs.tone ?? 'red'}`, onclick, ...attrs, tone: undefined }, label)
}
