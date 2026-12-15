import { patternExampleClipId } from '../core/audio'
import type { App } from '../app'
import { hanzi, wordById } from '../core/content'
import { h, icons, svg } from '../ui/dom'
import { exampleSlip, pairCard, paperCard, rubyText, topBar } from '../ui/components'
import { speak } from '../ui/speech'

/** Plain word list of the lesson, plus the grammar pattern cards. */
export function wordsScreen(app: App): HTMLElement {
  const { lesson, settings } = app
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
    h('h2', { class: 'section-title' }, `単語（${lesson.words.length}語）`),
    h(
      'div',
      { class: 'word-list' },
      lesson.words.map((w) =>
        h('button', { class: 'word-row', 'aria-label': `${w.simplified} ${w.ja}`, onclick: () => app.go(`word/${w.id}`) }, pairCard(w, settings.script, false)),
      ),
    ),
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

export function wordDetailScreen(app: App, id: string): HTMLElement {
  const word = wordById(app.lesson, id)
  if (app.settings.audioAutoplay) setTimeout(() => speak(word.simplified, { id: word.id }), 150)
  return h(
    'main',
    { class: 'screen word' },
    topBar({ title: hanzi(word, app.settings.script), back: { label: '単語リスト', onClick: () => app.go('words') }, onSettings: () => app.go('settings') }).el,
    h('section', { class: 'intro' }, pairCard(word, app.settings.script), word.example ? exampleSlip(word.example, app.settings.script, word.id) : null),
  )
}
