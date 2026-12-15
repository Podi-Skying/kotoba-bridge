import type { App } from '../app'
import { wordById } from '../core/content'
import { MatchingGame, tileKey, type Tile } from '../core/practice'
import { h, icons, svg } from '../ui/dom'
import { arrowStrip, button, chineseFace, japaneseFace, paperCard } from '../ui/components'
import { speak } from '../ui/speech'
import { enterFrom, reducedMotion, spring, VelocityTracker, type SpringHandle } from '../ui/motion'
import { playMatch, playWrong } from '../ui/sound'

/**
 * 5 Chinese cards on the left, 5 Japanese cards on the right. Tap one on
 * each side to pair them, or drag a card onto its partner. Practice only:
 * nothing here changes boxes.
 */
/** At most this many pairs on one board; more words come on the next board. */
export const PAIRS_PER_BOARD = 5

/** Splits words into boards of at most `size`, as even as possible (7 → 4 + 3). */
export function boardsOf<T>(items: T[], size = PAIRS_PER_BOARD): T[][] {
  const n = Math.max(1, Math.ceil(items.length / size))
  const out: T[][] = []
  let at = 0
  for (let i = 0; i < n; i++) {
    const take = Math.ceil((items.length - at) / (n - i))
    out.push(items.slice(at, at + take))
    at += take
  }
  return out
}

export function matchingView(app: App, wordIds: string[], onComplete: () => void): HTMLElement {
  const boards = boardsOf(wordIds)
  const host = h('div', { class: 'matching-pages' })
  const show = (i: number) => {
    const last = i + 1 >= boards.length
    const board = matchingBoard(app, boards[i], last ? onComplete : () => show(i + 1), boards.length > 1 ? `${i + 1}/${boards.length}` : undefined, last)
    host.replaceChildren(board)
    if (i > 0) {
      window.scrollTo(0, 0)
      enterFrom(board, 1)
    }
  }
  show(0)
  return host
}

function matchingBoard(app: App, wordIds: string[], onComplete: () => void, page: string | undefined, last: boolean): HTMLElement {
  const game = new MatchingGame(wordIds)
  const root = h('section', { class: 'matching' })
  const tiles = new Map<string, HTMLElement>()
  const tileOf = new Map<HTMLElement, Tile>()

  const mistakes = h('div', { class: 'mistakes', 'aria-live': 'polite' }, 'ミス 0')
  const doneSlot = h('div', { class: 'done-slot' })

  function makeTile(tile: Tile) {
    const word = wordById(app.lesson, tile.wordId)
    const el = h(
      'button',
      {
        class: 'tile',
        'data-testid': `tile-${tile.side}-${tile.wordId}`,
        'aria-label': tile.side === 'chinese' ? word.simplified : word.ja,
        onclick: () => {
          if (suppressClick) return
          tap(tile)
        },
      },
      paperCard(
        tile.side === 'chinese' ? 'left' : 'right',
        {},
        tile.side === 'chinese' ? chineseFace(word, app.settings.script) : japaneseFace(word.ja),
        h('span', { class: 'tick' }, svg(icons.check)),
      ),
    )
    tiles.set(tileKey(tile), el)
    tileOf.set(el, tile)
    enableDrag(el, tile)
    return el
  }

  function refresh() {
    for (const t of [...game.left, ...game.right]) {
      const el = tiles.get(tileKey(t))!
      el.classList.toggle('matched', game.matched.has(t.wordId))
      el.classList.toggle('selected', !!game.selected && tileKey(game.selected) === tileKey(t))
      el.classList.toggle('sel-red', t.side === 'chinese')
      el.setAttribute('aria-pressed', String(!!game.selected && tileKey(game.selected) === tileKey(t)))
      ;(el as HTMLButtonElement).disabled = game.matched.has(t.wordId)
    }
    mistakes.textContent = `ミス ${game.mistakes}`
  }

  function tap(tile: Tile) {
    const out = game.tap(tile)
    if (out.kind === 'matched') {
      playMatch()
      speak(wordById(app.lesson, out.wordId).simplified, { id: out.wordId })
      if (game.isComplete) {
        doneSlot.replaceChildren(
          !last ? button('次のペアへ', onComplete, { tone: 'primary', 'data-testid': 'matching-next' }) : button('テストへ進む', onComplete, { tone: 'primary', 'data-testid': 'matching-done' }),
        )
      }
    } else if (out.kind === 'mismatched') {
      playWrong()
      for (const t of [out.first, out.second]) nudge(tiles.get(tileKey(t))!)
    }
    refresh()
    return out
  }

  /** A wrong pair gives a small sideways spring instead of a fixed shake. */
  function nudge(el: HTMLElement) {
    el.classList.add('wrong')
    setTimeout(() => el.classList.remove('wrong'), 700)
    // The card being dragged already springs home; don't fight it.
    if (reducedMotion() || el.classList.contains('dragging')) return
    spring(0, 0, { velocity: 900, damping: 0.35, response: 0.25, onUpdate: (x) => (el.style.translate = x ? `${x}px 0` : '') })
  }

  // ---------------------------------------------------------------- drag to pair

  let suppressClick = false
  function enableDrag(el: HTMLElement, tile: Tile) {
    let start = { x: 0, y: 0 }
    let pos = { x: 0, y: 0 }
    let dragging = false
    let pointerId = -1
    let anim: SpringHandle[] = []
    let tracker = new VelocityTracker()

    el.addEventListener('pointerdown', (e) => {
      if (game.matched.has(tile.wordId)) return
      // Grab a card that is still springing back from where it is now.
      anim.forEach((a) => a.stop())
      anim = []
      start = { x: e.clientX - pos.x, y: e.clientY - pos.y }
      pointerId = e.pointerId
      dragging = false
      tracker = new VelocityTracker()
      tracker.add(e.clientX, e.clientY)
    })
    el.addEventListener('pointermove', (e) => {
      if (e.pointerId !== pointerId) return
      tracker.add(e.clientX, e.clientY)
      const x = e.clientX - start.x
      const y = e.clientY - start.y
      if (!dragging) {
        if (Math.hypot(x, y) < 10) return
        dragging = true
        el.setPointerCapture(e.pointerId)
        el.classList.add('dragging')
        // Picking up a card selects it, so a drop pairs it.
        if (!game.selected || tileKey(game.selected) !== tileKey(tile)) tap(tile)
      }
      pos = { x, y }
      place()
      highlightTarget(e.clientX, e.clientY)
    })
    const end = (e: PointerEvent) => {
      if (e.pointerId !== pointerId) return
      pointerId = -1
      if (!dragging) return
      dragging = false
      suppressClick = true
      setTimeout(() => (suppressClick = false), 0)
      const target = targetAt(e.clientX, e.clientY)
      clearTarget()
      let outcome: string | null = null
      if (target) {
        const t = tileOf.get(target)!
        outcome = tap(t).kind
      } else if (game.selected && tileKey(game.selected) === tileKey(tile)) {
        game.selected = null
        refresh()
      }
      el.classList.remove('dragging')
      // Matched: settle home softly. Missed or dropped: spring back with the release velocity.
      const v = tracker.velocity()
      const bounce = outcome === 'matched' ? 1 : 0.75
      const back = (axis: 'x' | 'y', vel: number) =>
        spring(pos[axis], 0, {
          damping: bounce,
          response: 0.35,
          velocity: vel,
          onUpdate: (val) => {
            pos[axis] = val
            place()
          },
        })
      anim = [back('x', v.x), back('y', v.y)]
    }
    el.addEventListener('pointerup', end)
    el.addEventListener('pointercancel', end)

    function place() {
      el.style.translate = pos.x || pos.y ? `${pos.x}px ${pos.y}px` : ''
      el.style.zIndex = pos.x || pos.y ? '5' : ''
    }
  }

  function targetAt(x: number, y: number): HTMLElement | null {
    const under = document.elementsFromPoint(x, y)
    for (const n of under) {
      const t = (n as HTMLElement).closest?.('.tile') as HTMLElement | null
      if (t && !t.classList.contains('dragging') && tileOf.has(t) && !(t as HTMLButtonElement).disabled) {
        const tile = tileOf.get(t)!
        if (game.selected && game.selected.side !== tile.side) return t
      }
    }
    return null
  }
  let hovered: HTMLElement | null = null
  function highlightTarget(x: number, y: number) {
    const t = targetAt(x, y)
    if (t === hovered) return
    hovered?.classList.remove('drop-target')
    hovered = t
    t?.classList.add('drop-target')
  }
  function clearTarget() {
    hovered?.classList.remove('drop-target')
    hovered = null
  }

  root.append(
    h('h2', { class: 'section-title', 'data-testid': 'matching-title' }, 'ペアを見つけよう', page ? h('span', { class: 'board-page' }, ` ${page}`) : ''),
    h('p', { class: 'hint' }, 'タップして つなげるか、カードを 相手の上へ ドラッグします'),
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
