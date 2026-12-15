// The app behaves like a native one: no page pinch-zoom and no double-tap
// zoom, which left the layout shifted or scaled. iOS Safari ignores
// user-scalable=no in the viewport tag, so the gestures are stopped here
// too. Text size follows the system setting (Dynamic Type) instead.

export function preventPageZoom(doc: Document = document) {
  const stop = (e: Event) => e.preventDefault()
  // Safari's own pinch events.
  doc.addEventListener('gesturestart', stop, { passive: false })
  doc.addEventListener('gesturechange', stop, { passive: false })
  doc.addEventListener('gestureend', stop, { passive: false })
  // Two fingers moving: a pinch. One finger still scrolls normally.
  doc.addEventListener(
    'touchmove',
    (e) => {
      if (e.touches.length > 1) e.preventDefault()
    },
    { passive: false },
  )
  // Double-tap zoom: html { touch-action: manipulation } in style.css.
}
