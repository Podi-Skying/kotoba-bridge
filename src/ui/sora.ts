import { h, icons, svg } from './dom'
import { SORA_POSE_FOR, soraLine, type SoraMoment, type SoraPose } from '../core/sora'

// Poses whose art file failed to load, so each one is requested only once.
const missing = new Set<SoraPose>()

export const soraSrc = (pose: SoraPose) => `${import.meta.env.BASE_URL}art/sora/${pose}.webp`

function placeholder(pose: SoraPose) {
  return h(
    'div',
    { class: 'sora-placeholder', role: 'img', 'aria-label': 'そら先生', 'data-pose': pose },
    h('span', { class: 'paw' }, svg(icons.paw)),
    h('span', {}, 'そら先生'),
    h('small', {}, pose),
  )
}

/**
 * そら先生 art for a pose. While the art file is missing it shows a paper
 * placeholder (withPlaceholder) or nothing at all.
 */
export function soraImage(pose: SoraPose, opts: { withPlaceholder?: boolean; size?: 'lg' | 'md' | 'sm' } = {}): HTMLElement {
  const { withPlaceholder = true, size = 'lg' } = opts
  const slot = h('div', { class: `sora sora-${size}`, 'data-testid': `sora-${pose}` })
  if (missing.has(pose)) {
    if (withPlaceholder) slot.append(placeholder(pose))
    else slot.hidden = true
    return slot
  }
  // Show the placeholder (or nothing) until the art has loaded, so a
  // missing file never flashes a broken-image icon.
  if (withPlaceholder) slot.append(placeholder(pose))
  else slot.hidden = true
  const img = h('img', { src: soraSrc(pose), alt: 'そら先生', decoding: 'async', draggable: 'false' }) as HTMLImageElement
  img.addEventListener('load', () => {
    slot.replaceChildren(img)
    slot.hidden = false
  })
  img.addEventListener('error', () => missing.add(pose))
  return slot
}

/** Small そら先生 with a speech bubble; the picture hides itself without art. */
export function soraSays(moment: SoraMoment, text = soraLine(moment), heading?: Node) {
  return h(
    'div',
    { class: 'sora-says', 'data-testid': 'sora-says', 'data-moment': moment, role: 'status' },
    soraImage(SORA_POSE_FOR[moment], { withPlaceholder: false, size: 'sm' }),
    h('div', { class: 'bubble', lang: 'ja' }, heading ?? null, h('p', {}, text)),
  )
}
