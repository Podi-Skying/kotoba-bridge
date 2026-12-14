import type { Lesson } from './core/content'
import type { Settings } from './core/backup'

/** Shared state handed to every screen. */
export interface App {
  lesson: Lesson
  settings: Settings
  /** Navigate to a hash route such as "", "learn", "review", "words", "settings". */
  go(route: string): void
}
