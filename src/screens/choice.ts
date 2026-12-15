import { soraSays } from '../ui/sora'
import type { App } from '../app'
import { hanzi, wordById } from '../core/content'
import type { ChoiceQuestion } from '../core/practice'
import { h } from '../ui/dom'
import { arrowStrip, button, chineseFace, directionBadge, japaneseFace, pairBalance, paperCard } from '../ui/components'
import { speak } from '../ui/speech'
import { playCorrect, playWrong } from '../ui/sound'
import { reducedMotion } from '../ui/motion'

/** What an option shows, so two options never look alike. */
export function optionLabel(app: App, skill: ChoiceQuestion['skill']) {
  return (id: string) => {
    const w = wordById(app.lesson, id)
    return skill === 'zhToJa' ? w.ja.trim() : hanzi(w, app.settings.script)
  }
}

/**
 * One multiple-choice question in the paper-pair look.
 * zhToJa: Chinese card on the left, "?" on the right, red arrow.
 * jaToZh: "?" on the left, Japanese card on the right, blue arrow.
 */
export function choiceView(
  app: App,
  q: ChoiceQuestion,
  isPractice: boolean,
  onNext: (correct: boolean) => void,
  /** Offered after a wrong pick: take the answer back (a mis-tap); the card returns tomorrow. */
  onUndo?: () => void,
): HTMLElement {
  const { lesson, settings } = app
  const word = wordById(lesson, q.wordId)
  const zhToJa = q.skill === 'zhToJa'

  const qmark = () => h('div', { class: `qmark ${zhToJa ? 'red' : 'blue'}` }, '？')
  const left = paperCard('left', { class: 'big' }, zhToJa ? chineseFace(word, settings.script) : qmark())
  const right = paperCard('right', { class: 'big' }, zhToJa ? qmark() : japaneseFace(word.ja))
  const feedback = h('div', { class: 'feedback' })
  const optionEls: HTMLButtonElement[] = []

  function choose(optionId: string, el: HTMLButtonElement) {
    if (optionEls[0].dataset.answered) return
    const correct = optionId === q.wordId
    section.dataset.answered = '1'
    for (const o of optionEls) {
      o.dataset.answered = '1'
      o.setAttribute('aria-disabled', 'true')
      if (o.dataset.id === q.wordId) o.classList.add('right')
      // Reveal pinyin on Chinese options after answering.
      o.querySelector('.ruby')?.classList.remove('py-hidden')
    }
    if (!correct) el.classList.add('wrong-pick')
    // Fill in the "?" card.
    if (zhToJa) right.replaceChildren(japaneseFace(word.ja))
    else left.replaceChildren(chineseFace(word, settings.script))
    ;(zhToJa ? right : left).classList.add(correct ? 'ok' : 'ng')
    if (!zhToJa || !correct) speak(word.simplified, { id: word.id })
    const answerText = zhToJa ? word.ja : hanzi(word, settings.script)
    // Sound, colour and そら先生 arrive on the same frame.
    if (correct) playCorrect()
    else playWrong()
    feedback.className = `feedback ${correct ? 'ok' : 'ng'}`
    feedback.replaceChildren(
      soraSays(
        correct ? 'correct' : 'wrong',
        undefined,
        h('div', { class: `verdict ${correct ? 'ok' : 'ng'}`, 'data-testid': 'verdict' }, correct ? '正解！' : `残念… 正解は「${answerText}」`),
      ),
      button('次へ', () => onNext(correct), { tone: 'blue', 'data-testid': 'next' }),
      !correct && onUndo
        ? h(
            'button',
            { class: 'btn plain undo', 'data-testid': 'undo', onclick: onUndo },
            '押しまちがえた？ 取り消して明日もう一度',
          )
        : '',
    )
    // Bring the 次へ button into view only when it is below the fold.
    requestAnimationFrame(() => {
      const r = feedback.getBoundingClientRect()
      if (feedback.isConnected && r.bottom > innerHeight) window.scrollBy({ top: r.bottom - innerHeight + 24, behavior: reducedMotion() ? 'auto' : 'smooth' })
    })
  }

  const options = q.options.map((id) => {
    const w = wordById(lesson, id)
    const face = zhToJa ? japaneseFace(w.ja) : chineseFace(w, settings.script)
    if (!zhToJa) face.querySelector('.ruby')?.classList.add('py-hidden')
    const el = h(
      'button',
      { class: 'option', 'data-testid': `option-${id}`, 'data-id': id, 'aria-label': zhToJa ? w.ja : w.simplified },
      paperCard(zhToJa ? 'right' : 'left', {}, face),
    )
    el.addEventListener('click', () => choose(id, el))
    optionEls.push(el)
    return el
  })

  if (zhToJa && settings.audioAutoplay) setTimeout(() => speak(word.simplified, { id: word.id }), 150)

  const section: HTMLElement = h(
    'section',
    // data-answer lets the automated tests pick the right option.
    { class: 'choice', 'data-answer': q.wordId },
    h('div', { class: 'badges' }, directionBadge(q.skill), isPractice ? h('span', { class: 'badge practice' }, '練習') : null),
    h('div', { class: `pair ${pairBalance(word, settings.script)}` }, left, arrowStrip(q.skill), right),
    h('div', { class: 'options' }, options),
    feedback,
  )
  return section
}
