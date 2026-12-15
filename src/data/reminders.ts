// そら先生's reminders: short Japanese lines that invite the learner back.
// Each is a template filled with the learner's own progress (a word that is
// due, one missed recently, one about to reach Box 7, the streak ...), so
// the message changes with what she is actually learning.
//
// Used by the home banner, the settings preview, the calendar reminder and
// (phase 2) the push notification.

/** One word, as a reminder shows it. */
export interface ReminderWord {
  hanzi: string
  pinyin: string
  /** Not known to the push server: templates that need it are skipped there. */
  ja?: string
}

export interface ReminderContext {
  /** Review cards waiting today. */
  due: number
  /** A card due today. */
  dueWord?: ReminderWord
  /** A word missed in the last 7 days. */
  wrongWord?: ReminderWord
  /** A word in Box 6: one more right answer reaches Box 7. */
  levelUpWord?: ReminderWord
  /** Current study streak (forgiving: one day off is fine). */
  streak: number
  /** Days since the last answer; null if never studied. */
  daysAway: number | null
  /** New words still available today. */
  newLeft: number
  /** Words learned so far, and in the lesson. */
  learned: number
  total: number
}

type Slot = 'due' | 'dueWord' | 'wrongWord' | 'levelUpWord' | 'streak' | 'away' | 'newLeft' | 'progress'

export interface ReminderTemplate {
  id: string
  /** What must be true for the template to make sense. */
  needs: Slot[]
  text: string
}

// Placeholders: {due} {word} {pinyin} {ja} (the needed word), {streak},
// {days}, {newLeft}, {learned}, {total}, {left}.
export const REMINDERS: readonly ReminderTemplate[] = [
  // Cards are due.
  { id: 'due-1', needs: ['due'], text: '今日の復習は{due}枚。そらと いっしょに 片づけよう。' },
  { id: 'due-2', needs: ['due', 'dueWord'], text: '{word}（{pinyin}）が 待ってるよ。覚えてるか 確かめにおいで。' },
  { id: 'due-3', needs: ['due', 'dueWord'], text: '今日の復習は{due}枚。まずは「{word}」から始めよう。' },
  { id: 'due-4', needs: ['due', 'dueWord'], text: '「{ja}」は中国語で なんだっけ？ 答えは アプリで。' },
  { id: 'due-5', needs: ['due', 'dueWord'], text: '{word}、そろそろ 忘れかけるころ。今 思い出すと しっかり残るよ。' },
  { id: 'due-6', needs: ['due'], text: '{due}枚だけ。5分で終わるよ。そらは ここで待ってるね。' },
  { id: 'due-7', needs: ['due', 'dueWord'], text: '{pinyin}…この音、どの漢字だったかな？' },
  { id: 'due-8', needs: ['due'], text: 'いちばん覚えやすいのは、忘れかけた今。復習{due}枚、いこう。' },
  // A word missed recently (gentle, never blaming).
  { id: 'wrong-1', needs: ['wrongWord'], text: 'この前まちがえた「{word}」、今日はきっとできるよ。' },
  { id: 'wrong-2', needs: ['wrongWord'], text: '{word}（{pinyin}）＝「{ja}」。もう一回 会いにいこう。' },
  { id: 'wrong-3', needs: ['wrongWord'], text: 'まちがえた単語ほど よく覚える。{word} で ためしてみよう。' },
  // Almost at the top box.
  { id: 'level-1', needs: ['levelUpWord'], text: '「{word}」はボックス6。あと1回 正解で いちばん上だよ。' },
  { id: 'level-2', needs: ['levelUpWord'], text: '{word}（{pinyin}）、もうすぐ卒業。最後のひと押し！' },
  // Streak.
  { id: 'streak-1', needs: ['streak'], text: '{streak}日つづいてるよ。今日も 1枚だけ やってみよう。' },
  { id: 'streak-2', needs: ['streak'], text: '毎日の{streak}日分が ちゃんと積み重なってる。えらいね。' },
  { id: 'streak-3', needs: ['streak', 'due'], text: '{streak}日目の 復習{due}枚。そらと いっしょなら すぐだよ。' },
  // Coming back after a break (welcome, no guilt).
  { id: 'away-1', needs: ['away'], text: 'おかえり！{days}日ぶりだね。ゆっくり 思い出していこう。' },
  { id: 'away-2', needs: ['away'], text: '{days}日 お休みしてたね。少しだけ 顔を見せてくれる？' },
  { id: 'away-3', needs: ['away', 'dueWord'], text: '{days}日ぶり。「{word}」、まだ覚えてるかな？' },
  // New words.
  { id: 'new-1', needs: ['newLeft'], text: '新しい単語が{newLeft}語 待ってるよ。ちょっと のぞいてみる？' },
  { id: 'new-2', needs: ['newLeft', 'progress'], text: '第5課は あと{left}語。今日 {newLeft}語 ふやそう。' },
  { id: 'new-3', needs: ['newLeft'], text: '今日の新しい単語、もう見た？ 聞いて、合わせて、覚えよう。' },
  // Progress.
  { id: 'progress-1', needs: ['progress'], text: 'これまで{learned}語 覚えたよ。{total}語まで いっしょに いこう。' },
  { id: 'progress-2', needs: ['progress'], text: '{learned}語の中国語が もう きみのもの。今日も ひとつ ふやそう。' },
  // Always fit (no data needed).
  { id: 'any-1', needs: [], text: 'そら先生だよ。今日の中国語、少しだけ やろう。' },
  { id: 'any-2', needs: [], text: '1日5分で じゅうぶん。続けることが いちばん大事。' },
  { id: 'any-3', needs: [], text: '声に出して 聞くだけでも いいよ。自動再生で 聞き流してみよう。' },
  { id: 'any-4', needs: [], text: '今日は どんな単語に 会えるかな？ そらと 見にいこう。' },
  { id: 'any-5', needs: [], text: 'ちょっと ひと休みに、中国語はいかが？' },
  { id: 'any-6', needs: [], text: 'にゃー。そろそろ 勉強の時間だよ。' },
]

function has(ctx: ReminderContext, slot: Slot): boolean {
  switch (slot) {
    case 'due':
      return ctx.due > 0
    case 'dueWord':
      return !!ctx.dueWord
    case 'wrongWord':
      return !!ctx.wrongWord
    case 'levelUpWord':
      return !!ctx.levelUpWord
    case 'streak':
      return ctx.streak >= 2
    case 'away':
      return ctx.daysAway !== null && ctx.daysAway >= 2
    case 'newLeft':
      return ctx.newLeft > 0
    case 'progress':
      return ctx.learned > 0 && ctx.total > 0
  }
}

function slotValues(t: ReminderTemplate, ctx: ReminderContext): Record<string, string> {
  const word = t.needs.includes('wrongWord') ? ctx.wrongWord : t.needs.includes('levelUpWord') ? ctx.levelUpWord : ctx.dueWord
  const values: Record<string, string> = {
    due: String(ctx.due),
    word: word?.hanzi ?? '',
    pinyin: word?.pinyin ?? '',
    ja: word?.ja ?? '',
    streak: String(ctx.streak),
    days: String(ctx.daysAway ?? 0),
    newLeft: String(ctx.newLeft),
    learned: String(ctx.learned),
    total: String(ctx.total),
    left: String(Math.max(0, ctx.total - ctx.learned)),
  }
  return values
}

/** Fills a template. The word slots take the word the template needs. */
export function fillReminder(t: ReminderTemplate, ctx: ReminderContext): string {
  const values = slotValues(t, ctx)
  return t.text.replace(/\{(\w+)\}/g, (_, k: string) => values[k] ?? '')
}

/** Every placeholder has a value (the push server knows a word's hanzi and pinyin, not its meaning). */
function fillable(t: ReminderTemplate, ctx: ReminderContext): boolean {
  const values = slotValues(t, ctx)
  return [...t.text.matchAll(/\{(\w+)\}/g)].every(([, k]) => !!values[k])
}

/** Templates that make sense for this learner right now. */
export function eligibleReminders(ctx: ReminderContext): ReminderTemplate[] {
  return REMINDERS.filter((t) => t.needs.every((s) => has(ctx, s)) && fillable(t, ctx))
}

export interface PickedReminder {
  id: string
  text: string
}

/**
 * Picks a reminder. Messages about her own words are twice as likely as
 * general ones; the previous message is never repeated right away.
 */
export function pickReminder(ctx: ReminderContext, lastId: string | null, random: () => number = Math.random): PickedReminder {
  let pool = eligibleReminders(ctx).filter((t) => t.id !== lastId)
  if (!pool.length) pool = REMINDERS.filter((t) => t.needs.length === 0 && t.id !== lastId)
  const weights = pool.map((t) => (t.needs.length ? 2 : 1))
  let r = random() * weights.reduce((a, b) => a + b, 0)
  let i = 0
  while (i < pool.length - 1 && r >= weights[i]) r -= weights[i++]
  return { id: pool[i].id, text: fillReminder(pool[i], ctx) }
}
