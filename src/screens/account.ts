import { h, icons, svg } from '../ui/dom'
import { chevron, listRow, listSection, rowIcon } from '../ui/components'
import { onSyncState, signIn, signOut, syncErrorText, syncNow, syncState, type SyncState } from '../sync/sync'

const when = (iso?: string) =>
  iso ? new Date(iso).toLocaleString('ja-JP', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : 'まだ'

/**
 * 「アカウント」: Google sign-in for syncing progress through the learner's
 * own Google Drive. Redraws itself as the sync status changes.
 */
export function accountSection(): HTMLElement {
  const slot = h('div', { class: 'account-slot', 'data-testid': 'account' })
  const googleMark = () => h('span', { class: 'row-icon google' }, svg(icons.google))

  async function run(fn: () => Promise<void>) {
    try {
      await fn()
    } catch {
      // The status line under the list says what went wrong.
    }
  }

  function draw(s: SyncState) {
    const rows: Node[] = []
    if (!s.account) {
      rows.push(
        listRow(h('span', { class: 'row-with-icon' }, googleMark(), 'Google でログイン'), chevron(), {
          onclick: () => run(signIn),
          'data-testid': 'google-sign-in',
        }),
      )
    } else {
      rows.push(
        listRow(
          h('span', { class: 'row-with-icon' }, googleMark(), h('span', { class: 'list-label' }, s.account.email, h('small', { 'data-testid': 'last-sync' }, s.phase === 'syncing' ? '同期中…' : `最終同期：${when(s.lastAt)}`))),
          undefined,
          { 'data-testid': 'account-email' },
        ),
      )
      if (s.phase === 'needs-sign-in')
        rows.push(
          listRow(h('span', { class: 'row-with-icon' }, rowIcon('sync', 'blue'), 'もう一度ログイン'), chevron(), {
            onclick: () => run(signIn),
            'data-testid': 'sign-in-again',
          }),
        )
      else
        rows.push(
          listRow(h('span', { class: 'row-with-icon' }, rowIcon('sync', 'green'), '今すぐ同期'), undefined, {
            onclick: () => run(() => syncNow(true)),
            'data-testid': 'sync-now',
            disabled: s.phase === 'syncing',
          }),
        )
      rows.push(
        listRow(h('span', { class: 'row-with-icon destructive' }, rowIcon('signOut', 'red'), 'ログアウト'), undefined, {
          onclick: () => run(signOut),
          'data-testid': 'sign-out',
        }),
      )
    }
    const problem =
      s.phase === 'error' ? syncErrorText(s.error) : s.phase === 'needs-sign-in' ? 'ログインの有効期限が切れました。「もう一度ログイン」をタップすると同期を続けます。' : ''
    slot.replaceChildren(
      listSection(
        'アカウント',
        rows,
        h(
          'span',
          {},
          h('span', { class: 'list-status', role: 'status', 'data-testid': 'sync-status' }, problem),
          s.account
            ? '記録は あなたの Google ドライブの、このアプリ専用の見えないフォルダに保存され、ほかの iPhone や iPad でも同じ記録で続けられます。ほかの人には見えません。'
            : 'Google でログインすると、記録が あなたの Google ドライブ（このアプリ専用の見えないフォルダ）に保存され、機種変更しても続きから学べます。ほかの人には見えません。',
        ),
      ),
    )
  }
  draw(syncState())
  const stop = onSyncState((s) => (slot.isConnected ? draw(s) : stop()))
  return slot
}
