import { soraSays } from '../ui/sora'
import type { App } from '../app'
import { wordById } from '../core/content'
import { AnswerQueue, makeQuestion, SKILLS, type SkillType } from '../core/practice'
import { shuffled } from '../core/leitner'
import { homeStats, logLearnMiss, passFirstTest } from '../store'
import { h } from '../ui/dom'
import { button, exampleSlip, pairCard, paperCard, topBar } from '../ui/components'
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
  const title = h('span', {})
  const body = h('div', { class: 'body' })
  const bar = topBar('', () => app.go(''))
  bar.querySelector('.topbar-title')!.replaceChildren(title)
  root.append(bar, body)

  const pool = app.lesson.words.map((w) => w.id)
  const items: TestItem[] = shuffled(wordIds.flatMap((wordId) => SKILLS.map((skill) => ({ wordId, skill }))))
  const queue = new AnswerQueue(items, (i) => `${i.wordId}|${i.skill}`)
  let cardsCreated = 0

  function show(el: HTMLElement, heading: string) {
    title.textContent = heading
    body.replaceChildren(el)
    window.scrollTo(0, 0)
  }

  function intro(i: number) {
    const word = wordById(app.lesson, wordIds[i])
    const last = i + 1 >= wordIds.length
    show(
      h(
        'section',
        { class: 'intro' },
        pairCard(word, app.settings.script),
        word.example ? exampleSlip(word.example, app.settings.script, word.id) : null,
        button(last ? 'マッチングへ' : '次の単語', () => (last ? matching() : intro(i + 1)), { tone: 'red', 'data-testid': 'learn-next' }),
      ),
      `① 覚える ${i + 1}/${wordIds.length}`,
    )
    if (app.settings.audioAutoplay) speak(word.simplified, { id: word.id })
  }

  function matching() {
    show(matchingView(app, wordIds, test), '② マッチング')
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
      `③ テスト ${Math.min(queue.scheduledAnswered + 1, queue.scheduledCount)}/${queue.scheduledCount}`,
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
    )
  }

  if (wordIds.length === 0) {
    show(paperCard('left', { class: 'summary' }, h('p', {}, '今日の新しい単語は終わりました。'), button('ホームへ', () => app.go(''), { tone: 'blue' })), '新しい単語')
  } else {
    intro(0)
  }
  return root
}
