import { patternExampleClipId } from '../core/audio'
import type { App } from '../app'
import { hanzi, wordById, type Word } from '../core/content'
import { addDays, compareDays, dayOf, parseDay } from '../core/calendarDay'
import { dueCards } from '../core/leitner'
import { cardId, SKILLS, type SkillType } from '../core/practice'
import { cardHistory } from '../core/stats'
import { allCards, allLogs, setSuspended } from '../store'
import { h, icons, svg } from '../ui/dom'
import { exampleSlip, listRow, listSection, pairCard, paperCard, rubyText, toggle, topBar } from '../ui/components'
import { speak } from '../ui/speech'
import { recordPanel } from '../ui/recordPanel'

type Filter = 'all' | 'due' | 'wrong' | 'rest' | 'new'
const FILTERS: { value: Filter; label: string }[] = [
  { value: 'all', label: 'すべて' },
  { value: 'due', label: '復習' },
  { value: 'wrong', label: 'まちがい' },
  { value: 'new', label: 'まだ' },
  { value: 'rest', label: 'お休み' },
]
let filter: Filter = 'all'
let query = ''

/** Word list (search, filters like Anki's browser), plus the grammar pattern cards. */
export async function wordsScreen(app: App): Promise<HTMLElement> {
  const { lesson, settings } = app
  const now = new Date()
  const [cards, logs] = await Promise.all([allCards(), allLogs()])
  const due = new Set(dueCards(cards, now).map((c) => c.wordId))
  const since = now.getTime() - 7 * 86_400_000
  const wrong = new Set(logs.filter((l) => !l.correct && Date.parse(l.answeredAt) >= since).map((l) => l.wordId))
  const rest = new Set(cards.filter((c) => c.suspended).map((c) => c.wordId))
  const started = new Set(cards.map((c) => c.wordId))
  const matches = (w: Word) => {
    const q = query.trim().toLowerCase()
    if (q) {
      const plain = (x: string) => x.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, '').toLowerCase()
      const hay = [w.simplified, w.traditional, w.ja, plain(w.pinyin)].join(' ')
      if (!hay.includes(q) && !hay.includes(plain(q))) return false
    }
    if (filter === 'due') return due.has(w.id)
    if (filter === 'wrong') return wrong.has(w.id)
    if (filter === 'rest') return rest.has(w.id)
    if (filter === 'new') return !started.has(w.id)
    return true
  }
  const tag = (w: Word) =>
    rest.has(w.id) ? h('span', { class: 'word-tag rest' }, 'お休み') : due.has(w.id) ? h('span', { class: 'word-tag due' }, '復習') : wrong.has(w.id) ? h('span', { class: 'word-tag' }, 'まちがい') : ''

  const list = h('div', { class: 'word-list', 'data-testid': 'word-list' })
  const count = h('h2', { class: 'section-title' })
  const chips = FILTERS.map((f) =>
    h('button', { class: 'filter-chip', 'aria-pressed': String(filter === f.value), 'data-testid': `filter-${f.value}`, onclick: () => setFilter(f.value) }, f.label),
  )
  function setFilter(f: Filter) {
    filter = f
    chips.forEach((c, i) => c.setAttribute('aria-pressed', String(FILTERS[i].value === f)))
    fill()
  }
  function fill() {
    const shown = lesson.words.filter(matches)
    count.textContent = filter === 'all' && !query ? `単語（${lesson.words.length}語）` : `単語（${shown.length} / ${lesson.words.length}語）`
    list.replaceChildren(
      ...(shown.length
        ? shown.map((w) =>
            h('button', { class: 'word-row', 'aria-label': `${w.simplified} ${w.ja}`, onclick: () => app.go(`word/${w.id}`) }, tag(w), pairCard(w, settings.script, false)),
          )
        : [h('p', { class: 'list-empty', 'data-testid': 'words-empty' }, 'あてはまる単語は ありません。')]),
    )
  }
  const search = h('input', { class: 'search', type: 'search', placeholder: '検索（漢字・ピンイン・日本語）', value: query, 'aria-label': '単語を検索', 'data-testid': 'search', enterkeyhint: 'search' })
  search.addEventListener('input', () => {
    query = search.value
    fill()
  })
  fill()

  return h(
    'main',
    { class: 'screen words' },
    topBar({ title: '単語リスト', back: { label: 'ホーム', onClick: () => app.go('') }, onSettings: () => app.go('settings') }).el,
    h(
      'button',
      { class: 'btn blue slideshow-start', 'data-testid': 'slideshow', onclick: () => app.go('slideshow') },
      h('span', { class: 'icon' }, svg(icons.play)),
      '自動再生（聞き流し）',
    ),
    search,
    h('div', { class: 'filters', role: 'group', 'aria-label': '絞り込み' }, chips),
    count,
    list,
    h('h2', { class: 'section-title' }, '文法：疑問詞'),
    lesson.patterns.map((p) =>
      paperCard(
        'left',
        { class: 'pattern' },
        h(
          'div',
          { class: 'pattern-head' },
          rubyText(p, settings.script, 'pattern-zh'),
          h('span', { class: 'pattern-ja' }, p.ja),
        ),
        p.examples.map((ex, i) =>
          h(
            'button',
            { class: 'pattern-ex', onclick: () => speak(ex.simplified, { id: patternExampleClipId(p.id, i) }), 'aria-label': `${ex.simplified} を聞く` },
            rubyText(ex, settings.script, 'ex-zh start'),
            h('span', { class: 'ex-ja' }, ex.ja),
          ),
        ),
      ),
    ),
  )
}

const SKILL_LABEL: Record<SkillType, string> = { zhToJa: '中国語 → 日本語', jaToZh: '日本語 → 中国語' }

function dayLabel(day: string | undefined, today: string): string {
  if (!day) return '—'
  if (day === today) return '今日'
  if (day === addDays(today, 1)) return '明日'
  if (day === addDays(today, -1)) return 'きのう'
  const { m, d } = parseDay(day)
  return `${m}月${d}日`
}

export async function wordDetailScreen(app: App, id: string): Promise<HTMLElement> {
  const word = wordById(app.lesson, id)
  if (app.settings.audioAutoplay) setTimeout(() => speak(word.simplified, { id: word.id }), 150)
  const now = new Date()
  const today = dayOf(now)
  const [cards, logs] = await Promise.all([allCards(), allLogs()])

  // Card info, like Anki's: box, next review, answers so far; and お休み (suspend).
  const rows = SKILLS.map((skill) => {
    const card = cards.find((c) => c.id === cardId(word.id, skill))
    if (!card) return listRow(h('span', {}, SKILL_LABEL[skill], h('small', {}, 'まだ学習していません')))
    const hist = cardHistory(logs, card.id)
    const info = h(
      'small',
      { 'data-testid': `info-${skill}` },
      card.suspended
        ? `ボックス${card.box} ・ お休み中（復習に出ません）`
        : `ボックス${card.box} ・ つぎの復習 ${compareDays(card.dueDay, today) <= 0 ? '今日' : dayLabel(card.dueDay, today)}`,
      h('br'),
      hist.answers ? `答えた回数 ${hist.answers}（正解 ${hist.correct}）・ 最後 ${dayLabel(hist.lastAnsweredAt && dayOf(new Date(hist.lastAnsweredAt)), today)}` : '',
    )
    return listRow(
      h('span', {}, SKILL_LABEL[skill], info),
      h('span', { class: 'list-accessory-inner' }, h('span', { class: 'list-value' }, 'お休み'), toggle(`${SKILL_LABEL[skill]} をお休み`, !!card.suspended, async (on) => {
        await setSuspended(card.id, on)
        card.suspended = on || undefined
        info.firstChild!.textContent = on ? `ボックス${card.box} ・ お休み中（復習に出ません）` : `ボックス${card.box} ・ つぎの復習 ${compareDays(card.dueDay, today) <= 0 ? '今日' : dayLabel(card.dueDay, today)}`
      }, `rest-${skill}`)),
      { class: 'card-info' },
    )
  })

  return h(
    'main',
    { class: 'screen word' },
    topBar({ title: hanzi(word, app.settings.script), back: { label: '単語リスト', onClick: () => app.go('words') }, onSettings: () => app.go('settings') }).el,
    h('section', { class: 'intro' }, pairCard(word, app.settings.script), word.example ? exampleSlip(word.example, app.settings.script, word.id) : null),
    recordPanel(word.id, !!word.example),
    listSection('カードの記録', rows, 'もう覚えた・今は休みたい単語は「お休み」にすると、もどすまで復習に出ません。'),
  )
}
