import type { App } from '../app'
import { wordById } from '../core/content'
import { ONBOARDED_KEY, type SoraPose } from '../core/sora'
import { LAST_SEEN_KEY } from '../core/release'
import { RELEASE } from '../data/release'
import { h, icons, svg, type Child } from '../ui/dom'
import { button, pairCard, speakControls, topBar } from '../ui/components'
import { enterFrom, horizontalPager, spring } from '../ui/motion'
import { soraImage } from '../ui/sora'

export function markOnboarded() {
  try {
    localStorage.setItem(ONBOARDED_KEY, '1')
    // A new install starts on the current version: no "what's new" for it.
    if (!localStorage.getItem(LAST_SEEN_KEY)) localStorage.setItem(LAST_SEEN_KEY, RELEASE.version)
  } catch {
    // Private mode: the tour shows again next time, which is harmless.
  }
}

export function isOnboarded(): boolean {
  try {
    return localStorage.getItem(ONBOARDED_KEY) === '1'
  } catch {
    return true
  }
}

interface Page {
  pose: SoraPose
  title: string
  body: (app: App) => Child[]
}

const PAGES: Page[] = [
  {
    pose: 'wave',
    title: 'こんにちは！ニーハオ！',
    body: () => [
      h('p', {}, 'わたしは そら先生。', h('br'), 'いっしょに 中国語の 単語を 覚えましょう。'),
      h('p', { class: 'soft' }, '1日 少しずつで だいじょうぶ。毎日つづけるのが いちばんです。'),
    ],
  },
  {
    pose: 'point',
    title: '紙カードの見方',
    body: (app) => [
      pairCard(wordById(app.lesson, 'L05-W11'), app.settings.script, false),
      h(
        'ul',
        { class: 'legend' },
        h('li', {}, h('span', { class: 'chip red' }, svg(icons.arrowRight)), h('span', {}, h('b', {}, '赤い →'), '　中国語 から 日本語')),
        h('li', {}, h('span', { class: 'chip blue' }, svg(icons.arrowLeft)), h('span', {}, h('b', {}, '青い ←'), '　日本語 から 中国語')),
      ),
      h('p', { class: 'soft' }, 'テストでは、上の矢印の色で どちら向きかが わかります。'),
    ],
  },
  {
    pose: 'think',
    title: '毎日の流れ',
    body: () => [
      h(
        'ol',
        { class: 'steps' },
        h('li', {}, h('b', {}, '新しい単語'), '　1日5語。カードを見て、声を聞きます。'),
        h('li', {}, h('b', {}, 'ペアあわせ'), '　中国語と日本語を つなげます。'),
        h('li', {}, h('b', {}, 'テスト'), '　→ と ← の両方で答えます。'),
        h('li', {}, h('b', {}, '復習'), '　次の日から、ちょうどいい日に また出てきます。'),
      ),
      h('p', { class: 'soft' }, 'まちがえても だいじょうぶ。まちがえたカードは 早めに もう一度 出てきます。'),
    ],
  },
  {
    pose: 'listen',
    title: '声を聞こう',
    body: (app) => {
      const w = wordById(app.lesson, 'L05-W01')
      return [
        h('div', { class: 'try-audio' }, h('span', { class: 'try-word', lang: 'zh-Hans' }, w.simplified), speakControls(w.simplified, w.id, '発音を聞く')),
        h(
          'ul',
          { class: 'legend' },
          h('li', {}, h('span', { class: 'chip blue' }, svg(icons.speaker)), h('span', {}, 'ふつうの速さで 聞く')),
          h('li', {}, h('span', { class: 'chip green' }, svg(icons.turtle)), h('span', {}, 'ゆっくり 聞く')),
        ),
        h('p', { class: 'soft' }, '声は「設定」→「声」で 変えられます。マナーモードだと 音が出ないことがあります。'),
      ]
    },
  },
  {
    pose: 'box',
    title: 'ホーム画面に追加とバックアップ',
    body: () => [
      h(
        'ol',
        { class: 'steps' },
        h('li', {}, 'Safariの ', h('b', {}, '共有ボタン'), ' →「', h('b', {}, 'ホーム画面に追加'), '」で、アプリのように 使えます。'),
        h('li', {}, '記録は この iPhone の中だけに 保存されます。ときどき「設定」→「', h('b', {}, '書き出す'), '」で 保存してね。'),
      ),
    ],
  },
]

export function welcomeScreen(app: App): HTMLElement {
  let index = 0
  let offset = 0
  const stage = h('div', { class: 'welcome-stage', 'aria-live': 'polite' })
  const dots = h('div', { class: 'dots', 'aria-hidden': 'true' })
  const nav = h('div', { class: 'welcome-nav' })
  const pageLabel = h('p', { class: 'visually-hidden' })

  function finish() {
    markOnboarded()
    app.go('')
  }

  const card = () => stage.firstElementChild as HTMLElement | null
  const apply = (dx: number) => {
    offset = dx
    const c = card()
    if (c) c.style.transform = dx ? `translate3d(${dx}px,0,0) rotate(${dx / 60}deg)` : ''
  }

  function render(dir: 1 | -1 | 0 = 0, velocity = 0) {
    const page = PAGES[index]
    const last = index === PAGES.length - 1
    offset = 0
    const el = h(
      'section',
      { class: 'paper welcome-card', 'data-testid': `welcome-page-${index + 1}` },
      soraImage(page.pose),
      h('h2', {}, page.title),
      ...page.body(app),
    )
    stage.replaceChildren(el)
    if (dir) enterFrom(el, dir, velocity)
    dots.replaceChildren(...PAGES.map((_, i) => h('span', { class: `dot ${i === index ? 'on' : ''}` })))
    pageLabel.textContent = `${index + 1} / ${PAGES.length}`
    nav.replaceChildren(
      index > 0 ? button('もどる', () => go(-1), { tone: 'secondary', 'data-testid': 'welcome-back' }) : h('span', {}),
      last
        ? button('はじめる', finish, { tone: 'primary', 'data-testid': 'welcome-start' })
        : button('つぎへ', () => go(1), { tone: 'primary', 'data-testid': 'welcome-next' }),
    )
    window.scrollTo(0, 0)
  }

  function go(d: 1 | -1, velocity = 0) {
    const next = Math.min(PAGES.length - 1, Math.max(0, index + d))
    if (next === index) return
    index = next
    render(d, velocity)
  }

  // Drag the card 1:1; a flick or a half-width drag turns the page.
  horizontalPager(stage, {
    canGo: (d) => (d === 1 ? index < PAGES.length - 1 : index > 0),
    apply,
    onCommit: (d, v) => {
      spring(offset, -d * stage.getBoundingClientRect().width, {
        velocity: v,
        response: 0.28,
        onUpdate: apply,
        onComplete: () => go(d, v),
      })
    },
  })

  render()
  const bar = topBar({
    title: 'はじめに',
    trailing: h('button', { class: 'btn plain nav-text', 'data-testid': 'welcome-skip', onclick: finish }, 'スキップ'),
  })
  return h('main', { class: 'screen welcome' }, bar.el, stage, dots, pageLabel, nav)
}
