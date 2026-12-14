import type { App } from '../app'
import { wordById } from '../core/content'
import { MatchingGame, tileKey, type Tile } from '../core/practice'
import { h, icons, svg } from '../ui/dom'
import { arrowStrip, button, chineseFace, japaneseFace, paperCard } from '../ui/components'
import { speak } from '../ui/speech'

/**
 * 5 Chinese cards on the left, 5 Japanese cards on the right. Tap one on
 * each side to pair them. Practice only: nothing here changes boxes.
 */
export function matchingView(app: App, wordIds: string[], onComplete: () => void): HTMLElement {
  const game = new MatchingGame(wordIds)
  const root = h('section', { class: 'matching' })
  const tiles = new Map<string, HTMLElement>()

  const mistakes = h('div', { class: 'mistakes' }, 'ミス 0')
  const doneSlot = h('div', { class: 'done-slot' })

  function makeTile(tile: Tile) {
    const word = wordById(app.lesson, tile.wordId)
    const el = h(
      'button',
      {
        class: 'tile',
        'data-testid': `tile-${tile.side}-${tile.wordId}`,
        'aria-label': tile.side === 'chinese' ? word.simplified : word.ja,
        onclick: () => tap(tile),
      },
      paperCard(
        tile.side === 'chinese' ? 'left' : 'right',
        {},
        tile.side === 'chinese' ? chineseFace(word, app.settings.script) : japaneseFace(word.ja),
        h('span', { class: 'tick' }, svg(icons.check)),
      ),
    )
    tiles.set(tileKey(tile), el)
    return el
  }

  function refresh() {
    for (const t of [...game.left, ...game.right]) {
      const el = tiles.get(tileKey(t))!
      el.classList.toggle('matched', game.matched.has(t.wordId))
      el.classList.toggle('selected', !!game.selected && tileKey(game.selected) === tileKey(t))
      el.classList.toggle('sel-red', t.side === 'chinese')
      ;(el as HTMLButtonElement).disabled = game.matched.has(t.wordId)
    }
    mistakes.textContent = `ミス ${game.mistakes}`
  }

  function tap(tile: Tile) {
    const out = game.tap(tile)
    if (out.kind === 'matched') {
      speak(wordById(app.lesson, out.wordId).simplified, { id: out.wordId })
      if (game.isComplete) {
        doneSlot.replaceChildren(button('テストへ進む', onComplete, { tone: 'red', 'data-testid': 'matching-done' }))
      }
    } else if (out.kind === 'mismatched') {
      for (const t of [out.first, out.second]) {
        const el = tiles.get(tileKey(t))!
        el.classList.remove('wrong')
        void el.offsetWidth // restart the animation
        el.classList.add('wrong')
        setTimeout(() => el.classList.remove('wrong'), 600)
      }
    }
    refresh()
  }

  root.append(
    h('h2', { class: 'section-title', 'data-testid': 'matching-title' }, 'ペアを見つけよう'),
    h('p', { class: 'hint' }, '左の中国語と右の日本語をタップしてつなげます'),
    h(
      'div',
      { class: 'board' },
      h('div', { class: 'col' }, game.left.map(makeTile)),
      arrowStrip(),
      h('div', { class: 'col' }, game.right.map(makeTile)),
    ),
    mistakes,
    doneSlot,
  )
  refresh()
  return root
}
