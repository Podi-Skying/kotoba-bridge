// Updates reach the installed app without a manual relaunch. The service
// worker takes over as soon as a new version is installed (autoUpdate:
// skipWaiting + clients.claim), but the page that is already open still
// runs the old code, and an iPhone home-screen app is often resumed, not
// restarted, for days. So: look for a new version whenever the app comes
// to the front, and when one takes over, reload at a calm moment (never in
// the middle of a quiz, a recording or 自動再生). The 「新しくなったよ」
// note then tells the learner what changed.

const BUSY = /^#\/(learn|review|slideshow)\b/

/** Reload only on calm screens, and not while a recorder sheet is open. */
export function calmToReload(hash: string, recorderOpen: boolean): boolean {
  return !BUSY.test(hash) && !recorderOpen
}

export function startUpdateWatch() {
  if (!('serviceWorker' in navigator)) return
  const sw = navigator.serviceWorker
  const check = () => void sw.getRegistration().then((r) => r?.update()).catch(() => {})
  document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && check())
  setInterval(() => document.visibilityState === 'visible' && check(), 30 * 60_000)

  // A first install also fires controllerchange: only an update counts.
  const hadController = !!sw.controller
  let pending = false
  const reloadIfCalm = () => {
    if (!pending) return
    if (document.visibilityState === 'visible' && calmToReload(location.hash, !!document.querySelector('.rec-inline[data-state="recording"], .rec-inline[data-state="recorded"]'))) {
      pending = false
      location.reload()
    }
  }
  sw.addEventListener('controllerchange', () => {
    if (!hadController) return
    pending = true
    reloadIfCalm()
  })
  window.addEventListener('hashchange', () => setTimeout(reloadIfCalm, 0))
  document.addEventListener('visibilitychange', reloadIfCalm)
}
