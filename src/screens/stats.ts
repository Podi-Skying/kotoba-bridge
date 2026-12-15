import type { App } from '../app'
import { parseDay } from '../core/calendarDay'
import { forecast, heatmap, retention, streak, studyDays, todayCounts } from '../core/stats'
import { studyCards, allLogs } from '../store'
import { h } from '../ui/dom'
import { paperCard, topBar } from '../ui/components'

const WEEKDAYS = ['日', '月', '火', '水', '木', '金', '土']
const weekday = (day: string) => {
  const { y, m, d } = parseDay(day)
  return WEEKDAYS[new Date(y, m - 1, d).getDay()]
}

/** 学習の記録: Anki-style statistics, all from answers actually given. */
export async function statsScreen(app: App): Promise<HTMLElement> {
  const now = new Date()
  const [cards, logs] = await Promise.all([studyCards(), allLogs()])
  const today = todayCounts(cards, logs, now)
  const run = streak(studyDays(logs), now)
  const week = forecast(cards, now, 7)
  const kept = retention(logs, now)
  const heat = heatmap(logs, now, 12)
  const rested = cards.filter((c) => c.suspended).length

  const stat = (label: string, value: string, testId: string, sub?: string) =>
    h('div', { class: 'stat' }, h('span', { class: 'stat-value', 'data-testid': testId }, value), h('span', { class: 'stat-label' }, label), sub ? h('small', {}, sub) : null)

  const top = Math.max(1, ...week.map((d) => d.count))
  const heatTop = Math.max(1, ...heat.map((d) => d.count))
  const level = (n: number) => (n === 0 ? 0 : Math.min(4, 1 + Math.floor((3 * n) / heatTop)))
  // Columns are weeks (oldest on the left), rows are weekdays.
  const firstWeekday = (() => {
    const { y, m, d } = parseDay(heat[0].day)
    return new Date(y, m - 1, d).getDay()
  })()

  return h(
    'main',
    { class: 'screen stats' },
    topBar({ title: '学習の記録', back: { label: 'ホーム', onClick: () => app.go('') }, onSettings: () => app.go('settings') }).el,
    paperCard(
      'none',
      { class: 'stat-card' },
      h('div', { class: 'chart-title' }, '今日'),
      h(
        'div',
        { class: 'stat-row' },
        stat('答えた', `${today.answered}`, 'stat-answered', today.answered ? `正解 ${today.correct}` : undefined),
        stat('新しい単語', `${today.newWords}`, 'stat-new'),
        stat('残りの復習', `${today.due}`, 'stat-due'),
      ),
    ),
    paperCard(
      'none',
      { class: 'stat-card' },
      h(
        'div',
        { class: 'stat-row' },
        stat('連続学習', `${run.days}日`, 'stat-streak', run.restedOneDay ? '1日休んでもOK' : run.studiedToday || !run.days ? undefined : '今日やると つづくよ'),
        stat('覚えている率', kept === null ? '—' : `${kept}%`, 'stat-retention', kept === null ? '復習5回から' : '最近30日の復習'),
      ),
      h('p', { class: 'stat-note' }, '1日休んでも 連続はとぎれません。2日つづけて休むと 0日から。'),
    ),
    paperCard(
      'none',
      { class: 'box-chart', role: 'img', 'aria-label': '7日間の復習予定 ' + week.map((d, i) => `${i === 0 ? '今日' : i === 1 ? '明日' : weekday(d.day)} ${d.count}枚`).join('、') },
      h('div', { class: 'chart-title' }, 'これからの復習（7日間）'),
      h(
        'div',
        { class: 'bars', 'data-testid': 'forecast' },
        week.map((d, i) =>
          h(
            'div',
            { class: 'bar-col' },
            h('span', { class: 'bar-n' }, String(d.count)),
            h('span', { class: `bar ${i === 0 ? 'red' : 'blue'}`, style: { height: `${Math.max(4, (70 * d.count) / top)}px` } }),
            h('span', { class: 'bar-i' }, i === 0 ? '今日' : i === 1 ? '明日' : weekday(d.day)),
          ),
        ),
      ),
    ),
    paperCard(
      'none',
      { class: 'heat-card', role: 'img', 'aria-label': `最近12週間で 勉強した日は${heat.filter((d) => d.count).length}日` },
      h('div', { class: 'chart-title' }, '勉強した日（12週間）'),
      h(
        'div',
        { class: 'heat', 'data-testid': 'heatmap', style: { '--offset': String(firstWeekday) } },
        heat.map((d, i) =>
          h('span', { class: `heat-cell l${level(d.count)}${i === heat.length - 1 ? ' today' : ''}`, title: `${d.day} ${d.count}回`, style: i === 0 ? { gridRowStart: String(firstWeekday + 1) } : undefined }),
        ),
      ),
      h('div', { class: 'heat-legend' }, '少ない', [0, 1, 2, 3, 4].map((l) => h('span', { class: `heat-cell l${l}` })), '多い'),
    ),
    rested ? h('p', { class: 'hint' }, `お休み中のカード：${rested}枚（単語のページで もどせます）`) : '',
  )
}
