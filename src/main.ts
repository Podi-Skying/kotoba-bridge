import './style.css'
import type { App } from './app'
import { LESSON_5 } from './core/content'
import { getSettings, requestPersistence, seedDemo } from './store'
import { loadAudioManifest, setPreferredVoice } from './ui/speech'
import { homeScreen } from './screens/home'
import { learnScreen } from './screens/learn'
import { reviewScreen } from './screens/review'
import { wordDetailScreen, wordsScreen } from './screens/words'
import { settingsScreen } from './screens/settings'
import { isOnboarded, welcomeScreen } from './screens/welcome'

const root = document.getElementById('app')!

async function start() {
  const params = new URLSearchParams(location.search)
  // Demo data for automated tests and screenshots only.
  if (params.has('demo')) await seedDemo(LESSON_5)

  const app: App = {
    lesson: LESSON_5,
    settings: await getSettings(),
    go(route) {
      if (location.hash.replace(/^#\/?/, '') === route) void render()
      else location.hash = `#/${route}`
    },
  }
  setPreferredVoice(app.settings.voiceURI)
  await loadAudioManifest()
  void requestPersistence()

  let renderId = 0
  async function render() {
    const id = ++renderId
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
        screen = wordsScreen(app)
        break
      case 'word':
        screen = wordDetailScreen(app, arg)
        break
      case 'settings':
        screen = await settingsScreen(app)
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
  }

  window.addEventListener('hashchange', () => void render())
  await render()
}

void start()
