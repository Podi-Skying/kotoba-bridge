import { recordButton } from '../ui/recordPanel'
import { soraSays } from '../ui/sora'
import type { App } from '../app'
import { wordById } from '../core/content'
import { AnswerQueue, makeQuestion, SKILLS, type SkillType } from '../core/practice'
import { shuffled } from '../core/leitner'
import { homeStats, logLearnMiss, passFirstTest } from '../store'
import { h } from '../ui/dom'
import { button, exampleSlip, pairCard, paperCard, topBar } from '../ui/components'
import { enterFrom, horizontalPager, spring } from '../ui/motion'
import { soraImage } from '../ui/sora'
import { speak } from '../ui/speech'
import { matchingView } from './matching'
import { choiceView } from './choice'

interface TestItem {
  wordId: string
  skill: SkillType
}

/**
 * New words: (1) look at each pair and listen, (2) matching game,
 * (3) choice test in both directions. A direction gets its Box 1 card
 * only after passing that direction's test.
 */
export async function learnScreen(app: App): Promise<HTMLElement> {
  const wordIds = (await homeStats(app.lesson, app.settings)).newIds
  const root = h('main', { class: 'screen learn' })
  const body = h('div', { class: 'body' })
  const bar = topBar({ back: { label: 'ホーム', onClick: () => app.go('') }, onSettings: () => app.go('settings') })
  root.append(bar.el, body)

  const pool = app.lesson.words.map((w) => w.id)
  const items: TestItem[] = shuffled(wordIds.flatMap((wordId) => SKILLS.map((skill) => ({ wordId, skill }))))
  const queue = new AnswerQueue(items, (i) => `${i.wordId}|${i.skill}`)
  let cardsCreated = 0

  // Overall progress: each word's card, the matching game, then every test question.
  const steps = () => wordIds.length + 1 + queue.scheduledCount
  function show(el: HTMLElement, heading: string, done: number, dir: 1 | -1 = 1, velocity = 0) {
    bar.setTitle(heading)
    bar.setProgress(done, steps())
    body.replaceChildren(el)
    window.scrollTo(0, 0)
    enterFrom(el, dir, velocity)
  }

  function intro(i: number, dir: 1 | -1 = 1, velocity = 0) {
    const word = wordById(app.lesson, wordIds[i])
    const last = i + 1 >= wordIds.length
    const hasEx = !!word.example
    const cards = h(
      'div',
      { class: 'swipe-area' },
      pairCard(word, app.settings.script, true, recordButton(word.id, hasEx, word.simplified, '録音', 'rec-open-word')),
      word.example ? exampleSlip(word.example, app.settings.script, word.id, recordButton(word.id, hasEx, word.simplified, '録音', 'rec-open-example')) : null,
    )
    // Swipe the cards like turning a page: left = next word, right = previous.
    horizontalPager(cards, {
      canGo: (d) => (d === 1 ? true : i > 0),
      apply: (dx) => (cards.style.transform = dx ? `translate3d(${dx}px,0,0)` : ''),
      onCommit: (d, v) => {
        const from = parseFloat(cards.style.transform.replace(/[^-\d.,]/g, '').split(',')[0]) || 0
        spring(from, -d * innerWidth, {
          velocity: v,
          response: 0.3,
          onUpdate: (x) => (cards.style.transform = `translate3d(${x}px,0,0)`),
          onComplete: () => (d === 1 ? (last ? matching() : intro(i + 1, 1, v)) : intro(i - 1, -1, v)),
        })
      },
    })
    show(
      h(
        'section',
        { class: 'intro' },
        cards,
        h('p', { class: 'hint' }, 'カードを左にスワイプしても 次へ進めます'),
        button(last ? 'マッチングへ' : '次の単語', () => (last ? matching() : intro(i + 1)), { tone: 'primary', 'data-testid': 'learn-next' }),
      ),
      `覚える ${i + 1}/${wordIds.length}`,
      i,
      dir,
      velocity,
    )
    if (app.settings.audioAutoplay) speak(word.simplified, { id: word.id })
  }

  function matching() {
    show(matchingView(app, wordIds, test), 'ペアあわせ', wordIds.length)
  }

  function test() {
    const entry = queue.current
    if (!entry) return done()
    const q = makeQuestion(entry.item.wordId, entry.item.skill, pool)
    show(
      choiceView(app, q, entry.isPractice, async (correct) => {
        if (correct) {
          await passFirstTest(entry.item.wordId, entry.item.skill)
          cardsCreated += 1
        } else {
          await logLearnMiss(entry.item.wordId, entry.item.skill, entry.isPractice)
        }
        queue.answer(correct)
        test()
      }),
      `テスト ${Math.min(queue.scheduledAnswered + 1, queue.scheduledCount)}/${queue.scheduledCount}`,
      wordIds.length + 1 + queue.scheduledAnswered,
    )
  }

  function done() {
    const failed = items.filter((i) => !queue.passed.has(`${i.wordId}|${i.skill}`)).length
    show(
      paperCard(
        'left',
        { class: 'summary' },
        h('h2', {}, 'おつかれさま！'),
        soraSays('learnDone'),
        h('p', {}, `${cardsCreated}枚のカードをボックス1に入れました。`, h('br'), '明日から復習に出てきます。'),
        failed ? h('p', { class: 'warn' }, `${failed}枚はまだ合格していません。次回もう一度出てきます。`) : null,
        button('ホームへ', () => app.go(''), { tone: 'blue', 'data-testid': 'learn-finish' }),
      ),
      '完了',
      steps(),
    )
  }

  if (wordIds.length === 0) {
    show(
      paperCard(
        'none',
        { class: 'summary empty-state' },
        soraImage('sleep', { withPlaceholder: false }),
        h('h2', {}, '今日の新しい単語は 終わりました'),
        h('p', {}, '明日 また 新しい単語が 出てきます。'),
        button('ホームへ', () => app.go(''), { tone: 'blue' }),
      ),
      '新しい単語',
      0,
    )
  } else {
    intro(0)
  }
  return root
}
