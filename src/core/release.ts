// When to show the release note: once per version, only to people who
// already used the app before this update. Pure, so it can be tested.

export const LAST_SEEN_KEY = 'kb-release-seen'

export interface ReleaseCheck {
  version: string
  /** The version last dismissed on this device, or null. */
  lastSeen: string | null
  /** False during the first-run tour: a new install never sees a note. */
  onboarded: boolean
}

/** Compares 2026.12.15 style versions: negative when a is older. */
export function compareVersions(a: string, b: string): number {
  const pa = a.split('.').map(Number)
  const pb = b.split('.').map(Number)
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] || 0) - (pb[i] || 0)
    if (d) return d
  }
  return 0
}

/** Shown when the last note seen here is older than this one (never after going back a version). */
export function shouldShowRelease(c: ReleaseCheck): boolean {
  if (!c.onboarded) return false
  if (!c.lastSeen || !/^\d+(\.\d+)*$/.test(c.lastSeen)) return true
  return compareVersions(c.lastSeen, c.version) < 0
}

export const MAX_BULLETS = 4

/** Checks a note before shipping (used by the unit test). */
export function releaseProblems(n: { version: string; bullets: string[] }): string[] {
  const out: string[] = []
  if (!/^\d{4}\.\d{2}\.\d{2}(\.\d+)?$/.test(n.version)) out.push('version must look like 2026.12.15')
  if (!n.bullets.length) out.push('needs at least one line')
  if (n.bullets.length > MAX_BULLETS) out.push(`at most ${MAX_BULLETS} lines`)
  for (const b of n.bullets) if (b.length > 70) out.push(`line too long: ${b.slice(0, 20)}…`)
  return out
}
