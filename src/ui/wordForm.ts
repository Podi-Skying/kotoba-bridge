// 「単語を追加」 / 「単語を編集」: the form for the learner's own cards, as a
// bottom sheet. A live preview shows the card as it will look, with each
// pinyin syllable over its character, so a wrong reading is easy to see.

import type { App } from '../app'
import { hanzi, type Word } from '../core/content'
import {
  findDuplicate,
  hanCount,
  inputFromWord,
  LIMITS,
  splitPinyin,
  validateCustom,
  wordFromInput,
  type CustomWordInput,
  type InputField,
} from '../core/userWords'
import { addCustom, customRecord, updateCustom } from '../userLesson'
import { pairCard, toggle } from './components'
import { h } from './dom'
import { openSheet } from './sheet'
import { loadAutoFill, type AutoFill } from './autoFill'

const EMPTY: CustomWordInput = { simplified: '', traditional: '', pinyin: '', ja: '', exampleSimplified: '', exampleTraditional: '', examplePinyin: '', exampleJa: '' }

interface FieldSpec {
  key: InputField
  label: string
  hint?: string
  max: number
  lang: string
  required?: boolean
}

const WORD_FIELDS: FieldSpec[] = [
  { key: 'simplified', label: '中国語（簡体字）', max: LIMITS.hanzi, lang: 'zh-CN', required: true },
  { key: 'traditional', label: '繁體字', hint: 'どちらかを入れると、もう一方は自動で入ります（直せます）。', max: LIMITS.hanzi, lang: 'zh-TW' },
  { key: 'pinyin', label: 'ピンイン', hint: '自動で入ります。読みがちがうときは直してください（声調は数字でもOK：ni3 → nǐ）。', max: 80, lang: 'zh-Latn' },
  { key: 'ja', label: '日本語の意味', max: LIMITS.ja, lang: 'ja', required: true },
]
const EXAMPLE_FIELDS: FieldSpec[] = [
  { key: 'exampleSimplified', label: '例文（簡体字）', max: LIMITS.sentence, lang: 'zh-CN' },
  { key: 'exampleTraditional', label: '例文の繁體字', max: LIMITS.sentence, lang: 'zh-TW' },
  { key: 'examplePinyin', label: '例文のピンイン', max: 200, lang: 'zh-Latn' },
  { key: 'exampleJa', label: '例文の日本語', max: LIMITS.sentenceJa, lang: 'ja' },
]

// Which field fills which: the other script, and the pinyin from the simplified form.
const PAIRS: { s: InputField; t: InputField; py: InputField }[] = [
  { s: 'simplified', t: 'traditional', py: 'pinyin' },
  { s: 'exampleSimplified', t: 'exampleTraditional', py: 'examplePinyin' },
]

/** Opens the form. With an id, edits that card (its learning record stays). */
export function openWordForm(app: App, editId?: string, onSaved?: (id: string) => void) {
  const rec = editId ? customRecord(editId) : undefined
  const value: CustomWordInput = rec?.word ? inputFromWord(rec.word) : { ...EMPTY }
  let learnFirst = false
  const inputs = new Map<InputField, HTMLInputElement>()
  const errors = new Map<InputField, HTMLElement>()
  let tried = false
  // A field the learner typed in herself is never overwritten.
  const touched = new Set<InputField>(rec ? (Object.keys(value) as InputField[]) : [])
  let auto: AutoFill | null = null
  void loadAutoFill()
    .then((a) => {
      auto = a
      for (const p of PAIRS) fillFrom(p.s)
      update()
    })
    .catch(() => {
      // Offline before the first load: everything can still be typed by hand.
    })

  function set(key: InputField, v: string) {
    value[key] = v
    const input = inputs.get(key)
    if (input) input.value = v
  }

  /** After a change in `key`: fill the other script and the pinyin, unless typed by hand. */
  function fillFrom(key: InputField) {
    if (!auto) return
    const p = PAIRS.find((x) => x.s === key || x.t === key)
    if (!p) return
    if (key === p.t && !touched.has(p.s)) set(p.s, auto.toSimplified(value[p.t]))
    if (key === p.s && !touched.has(p.t)) set(p.t, auto.toTraditional(value[p.s]))
    if (!touched.has(p.py)) set(p.py, auto.pinyin(value[p.s]).join(' '))
  }

  const field = (f: FieldSpec) => {
    const id = `wf-${f.key}`
    const input = h('input', {
      id,
      class: 'wf-input',
      type: 'text',
      value: value[f.key],
      maxlength: String(f.max),
      lang: f.lang,
      autocomplete: 'off',
      autocapitalize: 'off',
      spellcheck: 'false',
      'data-testid': id,
      'aria-describedby': `${id}-err ${id}-hint`,
    })
    input.addEventListener('input', () => {
      value[f.key] = input.value
      // Emptying a field gives it back to the automatic filling.
      if (input.value) touched.add(f.key)
      else touched.delete(f.key)
      fillFrom(f.key)
      update()
    })
    inputs.set(f.key, input)
    const err = h('p', { class: 'wf-error', id: `${id}-err`, 'data-testid': `${id}-err`, role: 'alert', hidden: true })
    errors.set(f.key, err)
    return h(
      'div',
      { class: 'wf-field' },
      h('label', { for: id, class: 'wf-label' }, f.label, f.required ? h('span', { class: 'wf-req' }, ' 必須') : ''),
      input,
      f.hint ? h('p', { class: 'wf-hint', id: `${id}-hint` }, f.hint) : '',
      err,
    )
  }

  const preview = h('div', { class: 'wf-preview', 'aria-live': 'polite', 'data-testid': 'wf-preview' })
  const syllables = h('p', { class: 'wf-hint', 'data-testid': 'wf-syllables' })
  const dup = h('p', { class: 'wf-warn', 'data-testid': 'wf-duplicate', hidden: true })
  const save = h('button', { class: 'btn blue', 'data-testid': 'wf-save', onclick: () => void submit() }, editId ? '保存する' : '追加する')

  function update() {
    const e = validateCustom(value)
    for (const [k, el] of errors) {
      const msg = tried || (k === 'pinyin' && value.pinyin) || (k === 'examplePinyin' && value.examplePinyin) ? e[k] : undefined
      el.textContent = msg ?? ''
      el.hidden = !msg
      inputs.get(k)!.setAttribute('aria-invalid', String(!!msg))
    }
    const n = hanCount(value.simplified)
    const py = splitPinyin(value.pinyin)
    syllables.textContent = n ? `漢字 ${n} ・ ピンイン ${py.length}${py.length ? `（${py.join(' ')}）` : ''}` : ''
    const d = value.simplified.trim() ? findDuplicate([...app.lesson.words], value.simplified, editId) : undefined
    dup.textContent = d ? `「${hanzi(d, app.settings.script)}」はもうあります（${d.ja}）。このまま追加もできます。` : ''
    dup.hidden = !d
    // Preview with what is filled in so far.
    if (n && value.ja.trim()) {
      const w = wordFromInput({ ...value, pinyin: py.length === n ? value.pinyin : '', exampleSimplified: '' })
      if (w.py.length !== n) w.py = Array.from({ length: n }, () => '')
      preview.replaceChildren(pairCard({ ...w, id: 'preview' } as Word, app.settings.script, false))
    } else preview.replaceChildren(h('p', { class: 'wf-hint' }, '中国語と日本語の意味を入れると、ここにカードが出ます。'))
  }

  async function submit() {
    tried = true
    const e = validateCustom(value)
    update()
    const first = (Object.keys(e) as InputField[])[0]
    if (first) {
      inputs.get(first)?.focus()
      return
    }
    save.setAttribute('disabled', '')
    try {
      const id = editId ? (await updateCustom(app, editId, value), editId) : await addCustom(app, value, learnFirst)
      sheet.close()
      onSaved?.(id)
    } finally {
      save.removeAttribute('disabled')
    }
  }

  const sheet = openSheet({
    title: editId ? '単語を編集' : '単語を追加',
    testId: 'word-form',
    children: [
      preview,
      ...WORD_FIELDS.slice(0, 3).map(field),
      syllables,
      ...WORD_FIELDS.slice(3).map(field),
      dup,
      h('details', { class: 'wf-more', open: value.exampleSimplified ? true : undefined }, h('summary', { 'data-testid': 'wf-example-toggle' }, '例文（なくてもOK）'), ...EXAMPLE_FIELDS.map(field)),
      editId
        ? ''
        : h('div', { class: 'wf-row' }, h('span', {}, '今日から学ぶ（新しい単語の先頭に）'), toggle('今日から学ぶ', false, (on) => (learnFirst = on), 'wf-learn-first')),
      h('p', { class: 'wf-hint' }, '声は端末の中国語音声で読みます。「発音れんしゅう」で自分の声も録音できます。'),
      save,
    ],
  })
  update()
}
