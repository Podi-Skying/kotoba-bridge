// Push handlers, loaded by the generated service worker (vite.config.ts
// workbox.importScripts). Shows そら's daily reminder and opens the app.
self.addEventListener('push', (event) => {
  let msg = {}
  try {
    msg = event.data ? event.data.json() : {}
  } catch {
    msg = { body: event.data ? event.data.text() : '' }
  }
  const base = self.registration.scope
  const shown = self.registration.showNotification(msg.title || 'そら先生', {
    body: msg.body || '今日の中国語、少しだけ やろう。',
    icon: base + 'icon-192.png',
    badge: base + 'icon-192.png',
    tag: 'daily-reminder',
    lang: 'ja',
    data: { url: msg.url || base },
  })
  const badge = typeof msg.badge === 'number' && self.navigator.setAppBadge ? self.navigator.setAppBadge(msg.badge).catch(() => {}) : Promise.resolve()
  event.waitUntil(Promise.all([shown, badge]))
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const url = (event.notification.data && event.notification.data.url) || self.registration.scope
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
      for (const c of list) {
        if (c.url.startsWith(self.registration.scope) && 'focus' in c) {
          return c.focus().then((w) => (w && 'navigate' in w ? w.navigate(url) : w))
        }
      }
      return self.clients.openWindow(url)
    }),
  )
})
