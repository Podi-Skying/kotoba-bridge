// The two libraries for the 「単語を追加」 form, in one chunk that loads only
// when the form opens (ui/autoFill.ts). About 1.4 MB, mostly opencc's
// phrase table (头发 → 頭髮, not 頭發), so it is not part of the offline
// install: the service worker caches it the first time the form is used.

import { pinyin } from 'pinyin-pro'
import * as cn2t from 'opencc-js/cn2t'
import * as t2cn from 'opencc-js/t2cn'

export { pinyin }
// Taiwan's standard characters, as in the textbook's 繁體字.
export const toTraditional = cn2t.Converter({ from: 'cn', to: 'tw' })
export const toSimplified = t2cn.Converter({ from: 'tw', to: 'cn' })
