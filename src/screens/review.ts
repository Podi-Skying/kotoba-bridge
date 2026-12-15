import { soraImage, soraSays } from '../ui/sora'
import { soraLine } from '../core/sora'
import type { App } from '../app'
import { AnswerQueue, makeQuestion } from '../core/practice'
import type { LearningCard } from '../core/backup'
import { answerReview, dueToday, postponeCard } from '../store'
import { h } from '../ui/dom'
import { button, paperCard, topBar } from '../ui/components'
import { choiceView } from './choice'
import { enterFrom } from '../ui/motion'

/**
 * Daily review: due cards only, shuffled, answered-today excluded.
 * A wrong card goes to the end of the round as practice; practice never
 * changes boxes.
 */
export async function reviewScreen(app: App): Promise<HTMLElement> {
  const due = await dueToday()
  const byId = new Map(due.map((c) => [c.id, c]))
  const queue = new AnswerQueue<LearningCard>(due, (c) => c.id)
  const pool = app.lesson.words.map((w) => w.id)

  const root = h('main', { class: 'screen review' })
  const bar = topBar({ back: { label: 'ホーム', onClick: () => app.go('') }, onSettings: () => app.go('settings') })
  const body = h('div', { class: 'body' })
  root.append(bar.el, body)
  let first = true

  function next() {
    const entry = queue.current
    if (!entry) return summary()
    const card = byId.get(entry.item.id)!
    bar.setTitle(`復習 ${Math.min(queue.scheduledAnswered + 1, queue.scheduledCount)}/${queue.scheduledCount}`)
    bar.setProgress(queue.scheduledAnswered, queue.scheduledCount)
    const view = choiceView(app, makeQuestion(card.wordId, card.skill, pool), entry.isPractice, async (correct) => {
      await answerReview(card, correct, entry.isPractice)
      queue.answer(correct)
      next()
    }, entry.isPractice ? undefined : async () => {
      // Nothing was logged: the card keeps its box and comes back tomorrow.
      await postponeCard(card)
      queue.skip()
      next()
    })
    body.replaceChildren(view)
    window.scrollTo(0, 0)
    // Each new question slides in from the right; the first one arrives with the screen.
    if (!first) enterFrom(view, 1)
    first = false
  }

  function summary() {
    const total = queue.scheduledCount
    const missed = queue.missedFirstTime.size
    const skipped = queue.skipped.size
    bar.setTitle(total ? '復習 完了' : '復習')
    bar.setProgress(total, total)
    body.replaceChildren(
      paperCard(
        total ? 'left' : 'none',
        { class: `summary ${total ? '' : 'empty-state'}` },
        h('h2', {}, total ? '復習完了！' : '今日の復習はありません'),
        total ? soraSays('reviewDone') : [soraImage('sleep', { withPlaceholder: false }), h('p', { role: 'status' }, soraLine('reviewEmpty'))],
        total ? h('p', { class: 'score' }, `${total - skipped}枚中 ${total - skipped - missed}枚 正解`) : null,
        missed ? h('p', {}, `間違えた${missed}枚は1つ下のボックスに戻り、明日もう一度出てきます。`) : null,
        skipped ? h('p', {}, `取り消した${skipped}枚は ボックスそのままで、明日もう一度出てきます。`) : null,
        button('ホームへ', () => app.go(''), { tone: 'blue', 'data-testid': 'review-finish' }),
      ),
    )
  }

  next()
  return root
}
