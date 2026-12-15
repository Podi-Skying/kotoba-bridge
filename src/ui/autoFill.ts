// Automatic pinyin (pinyin-pro) and 簡体字 ⇄ 繁體字 (opencc-js) for the
// 「単語を追加」 form. Both libraries are large, so they load only when the
// form opens, never with the app itself. Everything runs on the device.

export interface AutoFill {
  /** One syllable per hanzi, with tone marks, read in context. */
  pinyin(simplified: string): string[]
  toTraditional(simplified: string): string
  toSimplified(traditional: string): string
}

let loading: Promise<AutoFill> | null = null

export function loadAutoFill(): Promise<AutoFill> {
  loading ??= import('./autoFillLibs').then((m) => ({
    pinyin: (s: string) => (s.trim() ? (m.pinyin(s, { type: 'array', toneType: 'symbol', nonZh: 'removed' }) as string[]).filter(Boolean) : []),
    toTraditional: m.toTraditional,
    toSimplified: m.toSimplified,
  }))
  loading.catch(() => (loading = null))
  return loading
}
