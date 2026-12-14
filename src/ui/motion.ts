// Small spring engine for gesture-driven motion (no dependency).
// Springs start from the live value and carry velocity, so any animation
// can be grabbed and redirected mid-flight.

export const reducedMotion = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches

/** Apple's momentum projection: where a flick would come to rest (px). */
export function project(velocity: number, decelerationRate = 0.998) {
  return ((velocity / 1000) * decelerationRate) / (1 - decelerationRate)
}

/** Progressive resistance past a boundary. */
export function rubberband(overshoot: number, dimension: number, constant = 0.55) {
  return (overshoot * dimension * constant) / (dimension + constant * Math.abs(overshoot))
}

export interface SpringOptions {
  /** Damping ratio: 1 = no overshoot, < 1 = bounce. */
  damping?: number
  /** Response in seconds (period of the undamped spring). */
  response?: number
  /** Initial velocity in units per second. */
  velocity?: number
  onUpdate: (value: number) => void
  onComplete?: () => void
}

export interface SpringHandle {
  stop(): void
  /** Live value and velocity, for interrupting and handing off. */
  readonly value: number
  readonly velocity: number
}

/**
 * Animates from `from` to `to` with a damped spring, stepped at a fixed
 * small time step for stability. Returns a handle with the live value.
 */
export function spring(from: number, to: number, opts: SpringOptions): SpringHandle {
  const damping = opts.damping ?? 1
  const response = opts.response ?? 0.35
  const stiffness = Math.pow((2 * Math.PI) / response, 2)
  const friction = (4 * Math.PI * damping) / response
  let x = from
  let v = opts.velocity ?? 0
  let raf = 0
  let last = performance.now()
  let stopped = false

  const handle: SpringHandle = {
    stop() {
      stopped = true
      cancelAnimationFrame(raf)
    },
    get value() {
      return x
    },
    get velocity() {
      return v
    },
  }

  if (reducedMotion()) {
    x = to
    v = 0
    opts.onUpdate(to)
    opts.onComplete?.()
    return handle
  }

  const tick = (now: number) => {
    if (stopped) return
    let dt = Math.min(0.064, (now - last) / 1000)
    last = now
    while (dt > 0) {
      const h = Math.min(dt, 1 / 240)
      const a = -stiffness * (x - to) - friction * v
      v += a * h
      x += v * h
      dt -= h
    }
    if (Math.abs(x - to) < 0.3 && Math.abs(v) < 4) {
      x = to
      v = 0
      opts.onUpdate(to)
      opts.onComplete?.()
      return
    }
    opts.onUpdate(x)
    raf = requestAnimationFrame(tick)
  }
  opts.onUpdate(x)
  raf = requestAnimationFrame(tick)
  return handle
}

/** Tracks recent pointer positions to read the release velocity (px/s). */
export class VelocityTracker {
  private samples: { t: number; x: number; y: number }[] = []
  add(x: number, y: number, t = performance.now()) {
    this.samples.push({ t, x, y })
    while (this.samples.length > 2 && t - this.samples[0].t > 100) this.samples.shift()
  }
  velocity(): { x: number; y: number } {
    const s = this.samples
    if (s.length < 2) return { x: 0, y: 0 }
    const a = s[0]
    const b = s[s.length - 1]
    const dt = (b.t - a.t) / 1000
    if (dt <= 0) return { x: 0, y: 0 }
    return { x: (b.x - a.x) / dt, y: (b.y - a.y) / dt }
  }
}

/**
 * Horizontal pager gesture: follows the finger 1:1 after ~10 px of
 * horizontal movement, rubber-bands at the ends, and on release projects
 * the momentum to pick the next page, handing the release velocity to a
 * spring. Vertical drags are left to the page scroll.
 */
export function horizontalPager(
  el: HTMLElement,
  opts: {
    canGo: (dir: 1 | -1) => boolean
    onCommit: (dir: 1 | -1, velocity: number) => void
    apply: (dx: number) => void
  },
) {
  let startX = 0
  let startY = 0
  let dx = 0
  let state: 'idle' | 'pending' | 'drag' | 'scroll' = 'idle'
  let anim: SpringHandle | null = null
  let tracker = new VelocityTracker()
  const width = () => el.getBoundingClientRect().width || 320

  el.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return
    // Grab a moving card where it is, not where it was heading.
    const from = anim ? anim.value : 0
    anim?.stop()
    anim = null
    startX = e.clientX - from
    startY = e.clientY
    dx = from
    state = from !== 0 ? 'drag' : 'pending'
    if (state === 'drag') el.setPointerCapture(e.pointerId)
    tracker = new VelocityTracker()
    tracker.add(e.clientX, e.clientY)
  })
  el.addEventListener('pointermove', (e) => {
    if (state === 'idle' || state === 'scroll') return
    tracker.add(e.clientX, e.clientY)
    const rawX = e.clientX - startX
    const rawY = e.clientY - startY
    if (state === 'pending') {
      if (Math.abs(rawY) > 10 && Math.abs(rawY) > Math.abs(rawX)) {
        state = 'scroll'
        return
      }
      if (Math.abs(rawX) < 10) return
      state = 'drag'
      el.setPointerCapture(e.pointerId)
    }
    const dir: 1 | -1 = rawX < 0 ? 1 : -1
    dx = opts.canGo(dir) ? rawX : rubberband(rawX, width())
    opts.apply(dx)
  })
  const end = () => {
    if (state !== 'drag') {
      state = 'idle'
      return
    }
    state = 'idle'
    const v = tracker.velocity().x
    const projected = dx + project(v)
    const w = width()
    const dir: 1 | -1 = projected < 0 ? 1 : -1
    if (Math.abs(projected) > w / 2 && opts.canGo(dir)) {
      opts.onCommit(dir, v)
    } else {
      anim = spring(dx, 0, { damping: 1, response: 0.35, velocity: v, onUpdate: opts.apply, onComplete: () => (anim = null) })
    }
  }
  el.addEventListener('pointerup', end)
  el.addEventListener('pointercancel', end)
}

/** Slides a newly shown element in from the side, along the path it will leave by. */
export function enterFrom(el: HTMLElement, dir: 1 | -1, velocity = 0) {
  if (reducedMotion()) {
    el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 180, easing: 'ease-out' })
    return
  }
  const start = dir * Math.min(innerWidth, 560) * 0.6
  spring(start, 0, {
    damping: 1,
    response: 0.32,
    velocity,
    onUpdate: (x) => {
      el.style.transform = x === 0 ? '' : `translate3d(${x}px,0,0)`
      el.style.opacity = String(1 - Math.min(1, Math.abs(x) / Math.abs(start)) * 0.6)
    },
  })
}
