// Tiny DOM helper: h('div', { class: 'x', onclick: fn }, child, ...)

export type Child = Node | string | number | null | undefined | false | Child[]
type Attrs = Record<string, unknown>

export function h<K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Attrs = {}, ...children: Child[]): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag)
  for (const [key, value] of Object.entries(attrs)) {
    if (value === undefined || value === null || value === false) continue
    if (key.startsWith('on') && typeof value === 'function') {
      el.addEventListener(key.slice(2).toLowerCase(), value as EventListener)
    } else if (key === 'class') {
      el.className = String(value)
    } else if (key === 'style' && typeof value === 'object') {
      Object.assign(el.style, value)
    } else if (value === true) {
      el.setAttribute(key, '')
    } else {
      el.setAttribute(key, String(value))
    }
  }
  append(el, children)
  return el
}

function append(el: Node, children: Child[]) {
  for (const c of children) {
    if (c === null || c === undefined || c === false) continue
    if (Array.isArray(c)) append(el, c)
    else el.appendChild(c instanceof Node ? c : document.createTextNode(String(c)))
  }
}

/** Inline SVG from markup we wrote ourselves (icons only). */
export function svg(markup: string): HTMLElement {
  const span = document.createElement('span')
  span.className = 'icon'
  span.innerHTML = markup
  span.setAttribute('aria-hidden', 'true')
  return span
}

const line = (d: string) =>
  `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`

/**
 * One line-icon set: 24 px grid, 2 px stroke, round caps. The thick red and
 * blue card arrows are the method's own marks, not UI icons.
 */
export const icons = {
  arrowRight: `<svg viewBox="0 0 24 24"><path d="M3 12h15M12 5l7 7-7 7" fill="none" stroke="currentColor" stroke-width="3.6" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
  arrowLeft: `<svg viewBox="0 0 24 24"><path d="M21 12H6M12 5l-7 7 7 7" fill="none" stroke="currentColor" stroke-width="3.6" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
  back: line('<path d="M15 4.5 7.5 12l7.5 7.5"/>'),
  chevron: line('<path d="m9.5 6 6 6-6 6"/>'),
  close: line('<path d="M6 6l12 12M18 6 6 18"/>'),
  // Standard iOS-style gear: eight square teeth and a centre ring.
  gear: line('<path d="M10.32 4.18L10.63 1.79A10.3 10.3 0 0 1 13.37 1.79L13.68 4.18A8.0 8.0 0 0 1 16.34 5.28L18.25 3.81A10.3 10.3 0 0 1 20.19 5.75L18.72 7.66A8.0 8.0 0 0 1 19.82 10.32L22.21 10.63A10.3 10.3 0 0 1 22.21 13.37L19.82 13.68A8.0 8.0 0 0 1 18.72 16.34L20.19 18.25A10.3 10.3 0 0 1 18.25 20.19L16.34 18.72A8.0 8.0 0 0 1 13.68 19.82L13.37 22.21A10.3 10.3 0 0 1 10.63 22.21L10.32 19.82A8.0 8.0 0 0 1 7.66 18.72L5.75 20.19A10.3 10.3 0 0 1 3.81 18.25L5.28 16.34A8.0 8.0 0 0 1 4.18 13.68L1.79 13.37A10.3 10.3 0 0 1 1.79 10.63L4.18 10.32A8.0 8.0 0 0 1 5.28 7.66L3.81 5.75A10.3 10.3 0 0 1 5.75 3.81L7.66 5.28A8.0 8.0 0 0 1 10.32 4.18Z" stroke-width="1.8"/><circle cx="12" cy="12" r="3.3" stroke-width="1.8"/>'),
  speaker: line('<path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z"/><path d="M15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11"/>'),
  turtle: line(
    '<path d="M4.5 15.5a7 7 0 0 1 14 0z"/><path d="M8 15.5v2.5M15 15.5v2.5M18.5 13.5h1.5a1.5 1.5 0 0 0 0-3h-.5M4.5 15.5 3 16.5"/><path d="M8.5 11.5 11.5 9l3 2.5"/>',
  ),
  list: line('<path d="M9 6h11M9 12h11M9 18h11"/><circle cx="4.5" cy="6" r=".6" fill="currentColor"/><circle cx="4.5" cy="12" r=".6" fill="currentColor"/><circle cx="4.5" cy="18" r=".6" fill="currentColor"/>'),
  book: line('<path d="M4 5.5A1.5 1.5 0 0 1 5.5 4H11v15H5.5A1.5 1.5 0 0 0 4 20.5z"/><path d="M20 5.5A1.5 1.5 0 0 0 18.5 4H13v15h5.5a1.5 1.5 0 0 1 1.5 1.5z"/>'),
  share: line('<path d="M12 15V3.5M8 7.5l4-4 4 4"/><path d="M8 11H6.5A1.5 1.5 0 0 0 5 12.5v7A1.5 1.5 0 0 0 6.5 21h11a1.5 1.5 0 0 0 1.5-1.5v-7a1.5 1.5 0 0 0-1.5-1.5H16"/>'),
  restore: line('<path d="M12 3.5V15M8 11l4 4 4-4"/><path d="M4 15.5v3A2.5 2.5 0 0 0 6.5 21h11a2.5 2.5 0 0 0 2.5-2.5v-3"/>'),
  paw: line('<circle cx="7" cy="10" r="1.6"/><circle cx="10.5" cy="6.5" r="1.6"/><circle cx="14.5" cy="6.5" r="1.6"/><circle cx="18" cy="10" r="1.6"/><path d="M12 12c-3 0-5.5 3.5-5.5 5.5 0 1.5 1.2 2.5 2.7 2.5 1 0 1.8-.5 2.8-.5s1.8.5 2.8.5c1.5 0 2.7-1 2.7-2.5 0-2-2.5-5.5-5.5-5.5z"/>'),
  pawFilled: `<svg viewBox="0 0 24 24" fill="currentColor"><ellipse cx="6.2" cy="10.2" rx="2" ry="2.4"/><ellipse cx="10" cy="6.2" rx="2" ry="2.5"/><ellipse cx="14" cy="6.2" rx="2" ry="2.5"/><ellipse cx="17.8" cy="10.2" rx="2" ry="2.4"/><path d="M12 11.5c-3.2 0-6 3.6-6 6 0 1.7 1.3 2.8 3 2.8 1.1 0 1.9-.6 3-.6s1.9.6 3 .6c1.7 0 3-1.1 3-2.8 0-2.4-2.8-6-6-6z"/></svg>`,
  sync: line('<path d="M20 11.5A8 8 0 0 0 6.3 6.3L4 8.5"/><path d="M4 4v4.5h4.5"/><path d="M4 12.5a8 8 0 0 0 13.7 5.2l2.3-2.2"/><path d="M20 20v-4.5h-4.5"/>'),
  signOut: line('<path d="M14 4.5h3.5A1.5 1.5 0 0 1 19 6v12a1.5 1.5 0 0 1-1.5 1.5H14"/><path d="M10 8l-4 4 4 4M6 12h9.5"/>'),
  // Google's "G" mark, in its own colours (brand guidelines: do not recolour).
  google: `<svg viewBox="0 0 24 24"><path fill="#4285F4" d="M22.6 12.3c0-.8-.1-1.5-.2-2.3H12v4.3h5.9a5 5 0 0 1-2.2 3.3v2.7h3.6c2.1-1.9 3.3-4.8 3.3-8z"/><path fill="#34A853" d="M12 23c3 0 5.5-1 7.3-2.7l-3.6-2.7c-1 .7-2.2 1.1-3.7 1.1-2.9 0-5.3-1.9-6.2-4.5H2.1v2.8A11 11 0 0 0 12 23z"/><path fill="#FBBC05" d="M5.8 14.2a6.6 6.6 0 0 1 0-4.3V7.1H2.1a11 11 0 0 0 0 9.9z"/><path fill="#EA4335" d="M12 5.4c1.6 0 3.1.6 4.2 1.7l3.2-3.2A11 11 0 0 0 2.1 7.1l3.7 2.8C6.7 7.3 9.1 5.4 12 5.4z"/></svg>`,
  mic: line('<rect x="9" y="3.5" width="6" height="11" rx="3"/><path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v2.5"/>'),
  stop: `<svg viewBox="0 0 24 24" fill="currentColor"><rect x="6.5" y="6.5" width="11" height="11" rx="2"/></svg>`,
  trash: line('<path d="M4.5 7h15M9.5 7V4.5h5V7M6.5 7l1 12.5h9l1-12.5"/>'),
  plus: line('<path d="M12 5v14M5 12h14"/>'),
  pencil: line('<path d="M4 20h4L19 9l-4-4L4 16v4Z"/><path d="m13.5 6.5 4 4"/>'),
  eyeOff: line('<path d="M3 3l18 18"/><path d="M10.6 6.1A9.8 9.8 0 0 1 12 6c5 0 8.5 4.2 9.5 6-.5.9-1.6 2.4-3.2 3.7M6.6 7.6C4.6 8.9 3.1 10.8 2.5 12c1 1.8 4.5 6 9.5 6 1.5 0 2.9-.4 4.1-1"/><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2"/>'),
  eye: line('<path d="M2.5 12c1-1.8 4.5-6 9.5-6s8.5 4.2 9.5 6c-1 1.8-4.5 6-9.5 6s-8.5-4.2-9.5-6Z"/><circle cx="12" cy="12" r="3"/>'),
  repeat: line('<path d="M4.5 11V9.5a3 3 0 0 1 3-3h11"/><path d="m15.5 3.5 3 3-3 3"/><path d="M19.5 13v1.5a3 3 0 0 1-3 3h-11"/><path d="m8.5 20.5-3-3 3-3"/>'),
  chart: line('<path d="M4 20h16"/><path d="M7 16v-5M12 16V7M17 16v-8"/>'),
  bell: line('<path d="M6 16.5V11a6 6 0 0 1 12 0v5.5l1.5 1.5h-15z"/><path d="M10 20.5a2 2 0 0 0 4 0"/>'),
  calendar: line('<rect x="4" y="5.5" width="16" height="14.5" rx="2"/><path d="M4 10h16M8.5 3.5v4M15.5 3.5v4"/>'),
  checkmark: line('<path d="m5 12.5 4.5 4.5L19 7.5"/>'),
  // Player controls (filled, like the iOS media controls).
  play: `<svg viewBox="0 0 24 24" fill="currentColor"><path d="M8 5.2v13.6c0 .8.9 1.3 1.6.9l10.6-6.8a1 1 0 0 0 0-1.8L9.6 4.3C8.9 3.9 8 4.4 8 5.2z"/></svg>`,
  pause: `<svg viewBox="0 0 24 24" fill="currentColor"><rect x="6" y="4.5" width="4.2" height="15" rx="1.2"/><rect x="13.8" y="4.5" width="4.2" height="15" rx="1.2"/></svg>`,
  next: `<svg viewBox="0 0 24 24" fill="currentColor"><path d="M3.5 6.6v10.8c0 .7.8 1.1 1.4.7l7.6-5.4a.9.9 0 0 0 0-1.4L4.9 5.9c-.6-.4-1.4 0-1.4.7zM12 6.6v10.8c0 .7.8 1.1 1.4.7l7.6-5.4a.9.9 0 0 0 0-1.4l-7.6-5.4c-.6-.4-1.4 0-1.4.7z"/></svg>`,
  prev: `<svg viewBox="0 0 24 24" fill="currentColor"><path d="M20.5 6.6v10.8c0 .7-.8 1.1-1.4.7l-7.6-5.4a.9.9 0 0 1 0-1.4l7.6-5.4c.6-.4 1.4 0 1.4.7zM12 6.6v10.8c0 .7-.8 1.1-1.4.7L3 12.7a.9.9 0 0 1 0-1.4l7.6-5.4c.6-.4 1.4 0 1.4.7z"/></svg>`,
  shuffle: line('<path d="M3.5 7h3.2c1.6 0 3 .8 3.9 2.1l2.8 5.8c.9 1.3 2.3 2.1 3.9 2.1h3.2"/><path d="M3.5 17h3.2c1.6 0 3-.8 3.9-2.1M13.4 9.1c.9-1.3 2.3-2.1 3.9-2.1h3.2"/><path d="m18 4.5 2.5 2.5L18 9.5M18 14.5l2.5 2.5-2.5 2.5"/>'),
  sliders: line('<path d="M4 7h10M18 7h2M4 17h2M10 17h10"/><circle cx="16" cy="7" r="2"/><circle cx="8" cy="17" r="2"/>'),
  check: `<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="11" fill="currentColor"/><path d="M7 12.5l3.2 3.2L17 9" fill="none" stroke="#fff" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
}
