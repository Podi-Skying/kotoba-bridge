// kotoba-bridge-push: daily study reminders as Web Push for ことばブリッジ.
//   POST /subscribe    save or refresh this iPhone's reminder (time, time zone, due counts)
//   POST /unsubscribe  delete it
//   cron every 15 min  send today's reminder where it is time
// Stores only an anonymous push subscription and study counts, never who the learner is.

import { buildMessage, parseRecord, recordKey, shouldSend, type PushRecord } from './schedule'
import { sendPush, type Vapid } from './webpush'

interface KV {
  get(key: string, type: 'json'): Promise<unknown>
  put(key: string, value: string, opts?: { expirationTtl?: number }): Promise<void>
  delete(key: string): Promise<void>
  list(opts?: { prefix?: string; cursor?: string }): Promise<{ keys: { name: string }[]; list_complete: boolean; cursor?: string }>
}

export interface Env {
  SUBS: KV
  VAPID_PUBLIC: string
  VAPID_PRIVATE_JWK: string
  ALLOWED_ORIGIN: string
  APP_URL: string
}

/** Records are dropped 60 days after the app last refreshed them. */
const TTL = 60 * 86400

const vapid = (env: Env): Vapid => ({ publicKey: env.VAPID_PUBLIC, privateJwk: env.VAPID_PRIVATE_JWK, subject: env.APP_URL })

function cors(env: Env, origin: string | null): Record<string, string> {
  return origin === env.ALLOWED_ORIGIN
    ? { 'Access-Control-Allow-Origin': origin, 'Access-Control-Allow-Methods': 'POST, OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type', 'Access-Control-Max-Age': '86400', Vary: 'Origin' }
    : { Vary: 'Origin' }
}

const json = (status: number, body: object, headers: Record<string, string>) =>
  new Response(JSON.stringify(body), { status, headers: { ...headers, 'Content-Type': 'application/json' } })

async function readJson(req: Request): Promise<unknown> {
  const text = await req.text()
  if (text.length > 8192) throw new Error('too big')
  return JSON.parse(text)
}

export async function handleRequest(req: Request, env: Env): Promise<Response> {
  const origin = req.headers.get('Origin')
  const h = cors(env, origin)
  if (origin !== env.ALLOWED_ORIGIN) return json(403, { error: 'origin not allowed' }, h)
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: h })
  if (req.method !== 'POST') return json(405, { error: 'POST only' }, h)
  const path = new URL(req.url).pathname
  let body: unknown
  try {
    body = await readJson(req)
  } catch {
    return json(400, { error: 'bad json' }, h)
  }
  if (path === '/subscribe') {
    const rec = parseRecord(body)
    if (typeof rec === 'string') return json(400, { error: rec }, h)
    const key = await recordKey(rec.sub.endpoint)
    const old = (await env.SUBS.get(key, 'json')) as PushRecord | null
    // Keep "already sent today" so a refresh after studying does not send again.
    if (old?.lastDay) rec.lastDay = old.lastDay
    if (old?.lastId) rec.lastId = old.lastId
    await env.SUBS.put(key, JSON.stringify(rec), { expirationTtl: TTL })
    return json(200, { ok: true }, h)
  }
  if (path === '/unsubscribe') {
    const endpoint = (body as { endpoint?: unknown })?.endpoint
    if (typeof endpoint !== 'string' || endpoint.length > 1000) return json(400, { error: 'bad endpoint' }, h)
    await env.SUBS.delete(await recordKey(endpoint))
    return json(200, { ok: true }, h)
  }
  return json(404, { error: 'not found' }, h)
}

export async function runCron(env: Env, now = new Date(), fetcher: typeof fetch = fetch): Promise<{ sent: number; removed: number }> {
  let sent = 0
  let removed = 0
  let cursor: string | undefined
  do {
    const page = await env.SUBS.list({ prefix: 'sub:', cursor })
    for (const { name } of page.keys) {
      const rec = (await env.SUBS.get(name, 'json')) as PushRecord | null
      if (!rec) continue
      const today = shouldSend(rec, now)
      if (!today) continue
      const msg = buildMessage(today, rec.lastId ?? null, env.APP_URL)
      let status = 0
      try {
        status = await sendPush(rec.sub, msg, vapid(env), fetcher)
      } catch {
        continue // network trouble: the next run within 2 hours tries again
      }
      if (status === 404 || status === 410) {
        await env.SUBS.delete(name)
        removed++
      } else if (status >= 200 && status < 300) {
        rec.lastDay = today.day
        rec.lastId = msg.id
        await env.SUBS.put(name, JSON.stringify(rec), { expirationTtl: TTL })
        sent++
      }
    }
    cursor = page.list_complete ? undefined : page.cursor
  } while (cursor)
  return { sent, removed }
}

export default {
  fetch: (req: Request, env: Env) => handleRequest(req, env),
  scheduled: (_event: unknown, env: Env, ctx: { waitUntil(p: Promise<unknown>): void }) => ctx.waitUntil(runCron(env)),
}
