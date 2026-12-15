import { patternExampleClipId } from '../core/audio'
import type { App } from '../app'
import { hanzi, wordById, type Word } from '../core/content'
import { addDays, compareDays, dayOf, parseDay } from '../core/calendarDay'
import { dueCards } from '../core/leitner'
import { cardId, SKILLS, type SkillType } from '../core/practice'
import { cardHistory } from '../core/stats'
import { allCards, allLogs, setSuspended } from '../store'
import { h, icons, svg } from '../ui/dom'
import { exampleSlip, pairCard, paperCard, rubyText, toggle, topBar } from '../ui/components'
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

  // カードの記録: short and folded away, so the page is about the word itself.
  // Display only: the learning data and the review schedule are unchanged.
  const nextLabel = (dueDay: string) => (compareDays(dueDay, today) <= 0 ? '今日' : dayLabel(dueDay, today))
  const blocks = SKILLS.map((skill) => {
    const card = cards.find((c) => c.id === cardId(word.id, skill))
    const title = h('h3', { class: 'rec-dir' }, SKILL_LABEL[skill])
    if (!card) return h('div', { class: 'record-block', 'data-testid': `info-${skill}` }, title, h('p', { class: 'record-line' }, 'まだ学習していません'))
    const hist = cardHistory(logs, card.id)
    const last = logs.filter((l) => l.cardId === card.id && !l.isPractice).sort((a, b) => a.answeredAt.localeCompare(b.answeredAt)).at(-1)
    const status = last ? (last.correct ? '前回：正解' : '前回：まちがい') : 'まだ答えていません'
    const next = h('p', { class: 'record-line', 'data-testid': `next-${skill}` })
    const showNext = () => (next.textContent = card.suspended ? 'お休み中（復習に出ません）' : `次の復習：${nextLabel(card.dueDay)}`)
    showNext()
    const rate = hist.answers ? `正答率 ${Math.round((hist.correct / hist.answers) * 100)}%（${hist.correct} / ${hist.answers}回正解）` : '正答率 —'
    const details = h(
      'details',
      { class: 'record-more' },
      h('summary', {}, 'くわしく'),
      h('p', { class: 'record-line small' }, h('span', { class: 'box-chip' }, `ボックス ${card.box}`), `　最後に学習：${hist.lastAnsweredAt ? dayLabel(dayOf(new Date(hist.lastAnsweredAt)), today) : '—'}`),
    )
    return h(
      'div',
      { class: 'record-block', 'data-testid': `info-${skill}` },
      title,
      h('p', { class: `record-line status ${last?.correct ? 'ok' : ''}` }, status),
      next,
      h('p', { class: 'record-line' }, rate),
      h(
        'div',
        { class: 'record-rest' },
        h('span', {}, '復習をお休み'),
        toggle(`${SKILL_LABEL[skill]} をお休み`, !!card.suspended, async (on) => {
          await setSuspended(card.id, on)
          card.suspended = on || undefined
          showNext()
          summary.textContent = summaryText()
        }, `rest-${skill}`),
      ),
      details,
    )
  })
  const summaryText = () => {
    const mine = SKILLS.map((k) => cards.find((c) => c.id === cardId(word.id, k))).filter((c) => !!c)
    if (!mine.length) return 'まだ学習していません'
    const active = mine.filter((c) => !c.suspended)
    if (!active.length) return 'お休み中'
    const soonest = active.map((c) => c.dueDay).sort()[0]
    return `次の復習：${nextLabel(soonest)}`
  }
  const summary = h('span', { class: 'record-summary', 'data-testid': 'record-summary' }, summaryText())
  const recordsBody = h('div', { class: 'record-body', id: 'record-body', hidden: true }, blocks, h('p', { class: 'rec-note' }, 'もう覚えた・今は休みたいときは「復習をお休み」に。もどすまで復習に出ません。'))
  const recordsToggle = h(
    'button',
    { class: 'rec-toggle', 'aria-expanded': 'false', 'aria-controls': 'record-body', 'data-testid': 'record-toggle' },
    svg(icons.chart),
    h('span', { class: 'record-head' }, h('span', {}, '記録'), summary),
    h('span', { class: 'rec-chevron', 'aria-hidden': 'true' }, svg(icons.chevron)),
  )
  recordsToggle.addEventListener('click', () => {
    const open = recordsToggle.getAttribute('aria-expanded') !== 'true'
    recordsToggle.setAttribute('aria-expanded', String(open))
    recordsBody.hidden = !open
  })
  const records = h('section', { class: 'paper rec-panel record-panel', 'data-testid': 'records' }, recordsToggle, recordsBody)

  return h(
    'main',
    { class: 'screen word' },
    topBar({ title: hanzi(word, app.settings.script), back: { label: '単語リスト', onClick: () => app.go('words') }, onSettings: () => app.go('settings') }).el,
    h(
      'section',
      { class: 'intro' },
      pairCard(word, app.settings.script),
      word.example ? exampleSlip(word.example, app.settings.script, word.id) : null,
    ),
    recordPanel(word.id, !!word.example),
    records,
  )
}
