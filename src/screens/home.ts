import type { App } from '../app'
import { hanzi } from '../core/content'
import { boxDistribution } from '../core/practice'
import { allLogs, homeStats } from '../store'
import { reminderBanner, updateBadge } from '../ui/reminder'
import { pushSchedule, refreshPush } from '../push/push'
import { loadReminderPrefs } from '../core/reminderPrefs'
import { h, icons, svg } from '../ui/dom'
import { button, paperCard, topBar } from '../ui/components'
import { soraImage } from '../ui/sora'
import { releaseDue, showReleaseNote } from '../ui/releaseNote'

export async function homeScreen(app: App): Promise<HTMLElement> {
  const { lesson, settings } = app
  const [stats, logs] = await Promise.all([homeStats(lesson, settings), allLogs()])
  updateBadge(stats.due)
  // Keep the push server's counts current (after a review, the rest of today is 0).
  void refreshPush({ time: loadReminderPrefs().time, days: pushSchedule(lesson, stats.boxes, settings.script, new Date()) })
  const counts = boxDistribution(stats.boxes.map((c) => c.box))
  const top = Math.max(1, ...counts)
  const avatar = h('img', { class: 'nav-avatar', src: `${import.meta.env.BASE_URL}art/sora/face.webp`, alt: '', 'aria-hidden': 'true', draggable: 'false' })
  const bar = topBar({ title: 'ことばブリッジ', leading: avatar, onSettings: () => app.go('settings') })

  // After an update: the latest note, once, on the home screen only.
  if (releaseDue())
    setTimeout(() => {
      if (location.hash.replace(/^#\/?/, '') === '' || location.hash.startsWith('#/home')) showReleaseNote()
    }, 600)

  return h(
    'main',
    { class: 'screen home' },
    bar.el,
    h('p', { class: 'lesson-title' }, `第${lesson.lesson}課　${hanzi(lesson.title, settings.script)}`),
    reminderBanner(app, stats.boxes, logs),
    paperCard(
      'left',
      { class: 'due-card' },
      h('div', { class: 'due-label' }, '今日の復習'),
      stats.due
        ? h('div', { class: 'due-num' }, h('span', { class: 'due-count', 'data-testid': 'due-count' }, String(stats.due)), h('span', { class: 'due-unit' }, '枚'))
        : h(
            'div',
            { class: 'due-empty' },
            soraImage('sleep', { withPlaceholder: false, size: 'md' }),
            h('div', {}, h('span', { class: 'due-count', 'data-testid': 'due-count', 'aria-label': '0枚' }, '0'), h('p', {}, '今日の復習は ありません。')),
          ),
      button('復習する', () => app.go('review'), { tone: 'primary', disabled: stats.due === 0, 'data-testid': 'home-review' }),
    ),
    h(
      'button',
      { class: 'btn blue two-line', disabled: stats.newIds.length === 0, 'data-testid': 'home-learn', onclick: () => app.go('learn') },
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
    h(
      'div',
      { class: 'home-row' },
      h('button', { class: 'btn secondary', 'data-testid': 'home-words', onclick: () => app.go('words') }, svg(icons.book), '単語・文法'),
      h('button', { class: 'btn secondary', 'data-testid': 'home-stats', onclick: () => app.go('stats') }, svg(icons.chart), '学習の記録'),
    ),
  )
}
