import { loadOwnVoices } from './recordings/voice'
import { startUpdateWatch } from './pwa/update'
import './style.css'
import type { App } from './app'
import { LESSON_5 } from './core/content'
import { refreshLesson } from './userLesson'
import { getSettings, requestPersistence, seedDemo, seedDemoMany } from './store'
import { loadAudioManifest, setPreferredVoice } from './ui/speech'
import { homeScreen } from './screens/home'
import { learnScreen } from './screens/learn'
import { reviewScreen } from './screens/review'
import { wordDetailScreen, wordsScreen } from './screens/words'
import { slideshowScreen } from './screens/slideshow'
import { statsScreen } from './screens/stats'
import { stopActiveRecording } from './recordings/recorder'
import { stopRecordingPlayback } from './ui/recordPanel'
import { settingsScreen, voiceScreen } from './screens/settings'
import { setSoundsEnabled } from './ui/sound'
import { enterFrom } from './ui/motion'
import { preventPageZoom } from './ui/noZoom'
import { isOnboarded, welcomeScreen } from './screens/welcome'
import { onSyncMerged, startAutoSync } from './sync/sync'

const root = document.getElementById('app')!

async function start() {
  // Native-app feel from the first frame: no page pinch-zoom.
  preventPageZoom()
  const params = new URLSearchParams(location.search)
  // Demo data for automated tests and screenshots only.
  if (params.get('demo') === 'many') await seedDemoMany(LESSON_5, Number(params.get('extra') ?? 120))
  else if (params.has('demo')) await seedDemo(LESSON_5)

  const app: App = {
    lesson: LESSON_5,
    settings: await getSettings(),
    go(route) {
      if (location.hash.replace(/^#\/?/, '') === route) void render()
      else location.hash = `#/${route}`
    },
  }
  await refreshLesson(app)
  setPreferredVoice(app.settings.voiceURI)
  setSoundsEnabled(app.settings.sounds)
  // iOS Safari shows :active press states only when a touch listener exists.
  document.addEventListener('touchstart', () => {}, { passive: true })
  await loadAudioManifest()
  void loadOwnVoices()
  void requestPersistence()
  // Google sync. Reads the sign-in answer from the address before the router does.
  startAutoSync()
  startUpdateWatch()

  let renderId = 0
  let lastDepth = -1
  const depth = (route: string, arg?: string) => (route === '' ? 0 : arg || route === 'slideshow' ? 2 : 1)
  async function render() {
    const id = ++renderId
    // Leaving a page stops a recording (it is kept as a draft) and its playback.
    stopActiveRecording()
    stopRecordingPlayback()
    const [route, arg] = location.hash.replace(/^#\/?/, '').split('/')
    let screen: HTMLElement
    switch (route) {
      case 'learn':
        screen = await learnScreen(app)
        break
      case 'review':
        screen = await reviewScreen(app)
        break
      case 'words':
        screen = await wordsScreen(app)
        break
      case 'word':
        screen = await wordDetailScreen(app, arg)
        break
      case 'stats':
        screen = await statsScreen(app)
        break
      case 'slideshow':
        screen = await slideshowScreen(app)
        break
      case 'settings':
        screen = arg === 'voice' ? voiceScreen(app) : await settingsScreen(app)
        break
      case 'welcome':
        screen = welcomeScreen(app)
        break
      default:
        // First visit: そら先生's short tour before the home screen.
        screen = isOnboarded() ? await homeScreen(app) : welcomeScreen(app)
    }
    if (id !== renderId) return // a newer navigation won
    root.replaceChildren(screen)
    window.scrollTo(0, 0)
    // Deeper screens come in from the right and go back out to the right.
    const d = depth(route, arg)
    if (lastDepth >= 0 && d !== lastDepth) enterFrom(screen, d > lastDepth ? 1 : -1)
    lastDepth = d
  }

  // Progress from another device arrived: show it, unless a lesson is in progress.
  onSyncMerged(async () => {
    Object.assign(app.settings, await getSettings())
    await refreshLesson(app)
    setPreferredVoice(app.settings.voiceURI)
    setSoundsEnabled(app.settings.sounds)
    const [route, arg] = location.hash.replace(/^#\/?/, '').split('/')
    if (route === '' || route === 'words' || (route === 'settings' && !arg)) void render()
  })

  window.addEventListener('hashchange', () => void render())
  await render()
}

void start()
