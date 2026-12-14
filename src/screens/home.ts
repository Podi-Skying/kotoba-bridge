import type { App } from '../app'
import { hanzi } from '../core/content'
import { boxDistribution } from '../core/practice'
import { homeStats } from '../store'
import { h, icons, svg } from '../ui/dom'
import { paperCard } from '../ui/components'

export async function homeScreen(app: App): Promise<HTMLElement> {
  const { lesson, settings } = app
  const stats = await homeStats(lesson, settings)
  const counts = boxDistribution(stats.boxes.map((c) => c.box))
  const top = Math.max(1, ...counts)

  return h(
    'main',
    { class: 'screen home' },
    h(
      'header',
      { class: 'home-head' },
      h('span', { class: 'round spacer' }),
      h('div', {}, h('h1', {}, 'ことばブリッジ'), h('p', { class: 'lesson-title' }, `第${lesson.lesson}課　${hanzi(lesson.title, settings.script)}`)),
      h('button', { class: 'round', 'aria-label': '設定', 'data-testid': 'home-settings', onclick: () => app.go('settings') }, svg(icons.gear)),
    ),
    paperCard(
      'left',
      { class: 'due-card' },
      h('div', { class: 'due-label' }, '今日の復習'),
      h('div', { class: 'due-count', 'data-testid': 'due-count' }, String(stats.due)),
      h('div', { class: 'due-unit' }, '枚'),
      h(
        'button',
        { class: `btn ${stats.due ? 'red' : 'gray'}`, disabled: stats.due === 0, 'data-testid': 'home-review', onclick: () => app.go('review') },
        '復習する',
      ),
    ),
    h(
      'button',
      { class: `btn two-line ${stats.newIds.length ? 'blue' : 'gray'}`, disabled: stats.newIds.length === 0, 'data-testid': 'home-learn', onclick: () => app.go('learn') },
      h('span', {}, stats.newIds.length ? `新しい単語（${stats.newIds.length}語）` : '今日の新しい単語は終わりました'),
      h('small', {}, `今日 ${stats.introducedToday}/${settings.dailyNewLimit} ・ 学習済み ${stats.learnedWords}/${lesson.words.length}`),
    ),
    paperCard(
      'none',
      {
        class: 'box-chart',
        role: 'img',
        'aria-label': 'ボックス別カード数 ' + counts.map((n, i) => `ボックス${i + 1} ${n}枚`).join('、'),
      },
      h('div', { class: 'chart-title' }, 'ボックス別カード数'),
      h(
        'div',
        { class: 'bars' },
        counts.map((n, i) =>
          h(
            'div',
            { class: 'bar-col' },
            h('span', { class: 'bar-n' }, String(n)),
            h('span', { class: `bar ${i < 3 ? 'red' : 'blue'}`, style: { height: `${Math.max(4, (70 * n) / top)}px` } }),
            h('span', { class: 'bar-i' }, String(i + 1)),
          ),
        ),
      ),
    ),
    h('button', { class: 'btn paper-btn', 'data-testid': 'home-words', onclick: () => app.go('words') }, svg(icons.list), '単語リスト・文法'),
  )
}
