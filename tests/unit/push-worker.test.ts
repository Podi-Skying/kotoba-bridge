import { describe, expect, it, vi } from 'vitest'
import { b64urlDecode, b64urlEncode, encryptPayload, vapidAuthorization } from '../../worker/src/webpush'
import { buildMessage, localNow, parseRecord, recordKey, shouldSend, type PushRecord } from '../../worker/src/schedule'
import { handleRequest, runCron, type Env } from '../../worker/src/index'

// RFC 8291 Appendix A: fixed keys and salt give a known message.
const rfc = {
  plaintext: 'When I grow up, I want to be a watermelon',
  asPrivate: 'yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw',
  asPublic: 'BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8',
  uaPrivate: 'q1dXpw3UpT5VOmu_cf_v6ih07Aems3njxI-JWgLcM94',
  uaPublic: 'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4',
  auth: 'BTBZMqHH6r4Tts7J_aSIgg',
  salt: 'DGv6ra1nlYgDCS1FRnbzlw',
  body: 'DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN',
}

async function keyPair(priv: string, pub: string, usage: KeyUsage[], alg: EcKeyImportParams): Promise<CryptoKeyPair> {
  const p = b64urlDecode(pub)
  const jwk = { kty: 'EC', crv: 'P-256', d: priv, x: b64urlEncode(p.slice(1, 33)), y: b64urlEncode(p.slice(33, 65)), ext: true }
  const privateKey = await crypto.subtle.importKey('jwk', jwk, alg, true, usage)
  const publicKey = await crypto.subtle.importKey('raw', p, alg, true, [])
  return { privateKey, publicKey }
}

describe('Web Push encryption (RFC 8291)', () => {
  it('matches the RFC example byte for byte', async () => {
    const serverKeys = await keyPair(rfc.asPrivate, rfc.asPublic, ['deriveBits'], { name: 'ECDH', namedCurve: 'P-256' })
    const out = await encryptPayload({ p256dh: rfc.uaPublic, auth: rfc.auth }, new TextEncoder().encode(rfc.plaintext), { salt: b64urlDecode(rfc.salt), serverKeys })
    expect(b64urlEncode(out)).toBe(rfc.body)
  })

  it('a fresh message has a new salt and key each time', async () => {
    const keys = { p256dh: rfc.uaPublic, auth: rfc.auth }
    const a = await encryptPayload(keys, new TextEncoder().encode('x'))
    const b = await encryptPayload(keys, new TextEncoder().encode('x'))
    expect(b64urlEncode(a.slice(0, 16))).not.toBe(b64urlEncode(b.slice(0, 16)))
    expect(a.length).toBe(16 + 4 + 1 + 65 + 1 + 1 + 16)
  })
})

describe('VAPID', () => {
  it('signs a JWT for the push service origin that the public key verifies', async () => {
    const pair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify'])
    const publicKey = b64urlEncode(new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey)))
    const privateJwk = JSON.stringify(await crypto.subtle.exportKey('jwk', pair.privateKey))
    const now = Date.parse('2026-12-15T10:00:00Z')
    const auth = await vapidAuthorization('https://web.push.apple.com/abc', { publicKey, privateJwk, subject: 'https://podi-skying.github.io/kotoba-bridge/' }, now)
    const m = auth.match(/^vapid t=([^.]+)\.([^.]+)\.([^,]+), k=(.+)$/)!
    expect(m[4]).toBe(publicKey)
    const claims = JSON.parse(new TextDecoder().decode(b64urlDecode(m[2])))
    expect(claims).toEqual({ aud: 'https://web.push.apple.com', exp: now / 1000 + 12 * 3600, sub: 'https://podi-skying.github.io/kotoba-bridge/' })
    const ok = await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, pair.publicKey, b64urlDecode(m[3]), new TextEncoder().encode(`${m[1]}.${m[2]}`))
    expect(ok).toBe(true)
  })
})

const sub = { endpoint: 'https://web.push.apple.com/QGuQyavXutnMH', keys: { p256dh: rfc.uaPublic, auth: rfc.auth } }
const record = (patch: Partial<PushRecord> = {}): PushRecord => ({
  sub,
  time: '19:00',
  tz: 'Asia/Tokyo',
  days: [
    { day: '2026-12-15', due: 4, words: [{ h: '学习', p: 'xuéxí' }] },
    { day: '2026-12-16', due: 0, words: [] },
  ],
  ...patch,
})

describe('what the server keeps, and when it sends', () => {
  it('accepts only a push service subscription, a time, a time zone and counts', () => {
    expect(parseRecord(record())).toEqual(record())
    expect(parseRecord({ ...record(), sub: { ...sub, endpoint: 'https://evil.example/x' } })).toBe('unknown push service')
    expect(parseRecord({ ...record(), time: '7pm' })).toBe('bad time')
    expect(parseRecord({ ...record(), tz: 'Mars/Base' })).toBe('bad time zone')
    expect(parseRecord({ ...record(), days: [{ day: 'x', due: 1, words: [] }] })).toBe('bad day')
    // Anything else in the body (a name, an email) is not kept.
    const extra = parseRecord({ ...record(), email: 'a@b.c', name: 'Aya' }) as PushRecord
    expect(JSON.stringify(extra)).not.toMatch(/a@b\.c|Aya/)
  })

  it('local time follows the time zone', () => {
    expect(localNow(new Date('2026-12-15T10:05:00Z'), 'Asia/Tokyo')).toEqual({ day: '2026-12-15', minutes: 19 * 60 + 5 })
    expect(localNow(new Date('2026-12-15T10:05:00Z'), 'Asia/Taipei')).toEqual({ day: '2026-12-15', minutes: 18 * 60 + 5 })
  })

  it('sends from the chosen time for 2 hours, once a day, only with reviews waiting', () => {
    const at = (iso: string, r = record()) => shouldSend(r, new Date(iso))
    expect(at('2026-12-15T09:45:00Z')).toBeNull() // 18:45 Tokyo
    expect(at('2026-12-15T10:00:00Z')?.due).toBe(4) // 19:00
    expect(at('2026-12-15T11:45:00Z')?.due).toBe(4) // 20:45
    expect(at('2026-12-15T12:00:00Z')).toBeNull() // 21:00
    expect(at('2026-12-15T10:00:00Z', record({ lastDay: '2026-12-15' }))).toBeNull()
    expect(at('2026-12-16T10:00:00Z')).toBeNull() // nothing due on the 16th
    expect(at('2026-12-17T10:00:00Z')).toBeNull() // no counts for that day
  })

  it('the message names one of her due words, without its meaning', () => {
    for (let i = 0; i < 50; i++) {
      const m = buildMessage(record().days[0], null, 'https://podi-skying.github.io/kotoba-bridge/', () => i / 50)
      expect(m.body).not.toMatch(/[{}]|「」|undefined/)
      expect(m.title).toBe('そら先生')
      expect(m.url).toBe('https://podi-skying.github.io/kotoba-bridge/#/review')
      expect(m.badge).toBe(4)
    }
    const bodies = new Set(Array.from({ length: 50 }, (_, i) => buildMessage(record().days[0], null, 'x', () => i / 50).body))
    expect([...bodies].some((b) => b.includes('学习'))).toBe(true)
  })
})

function memoryKV() {
  const m = new Map<string, string>()
  return {
    map: m,
    get: async (k: string) => (m.has(k) ? JSON.parse(m.get(k)!) : null),
    put: async (k: string, v: string) => void m.set(k, v),
    delete: async (k: string) => void m.delete(k),
    list: async ({ prefix = '' } = {}) => ({ keys: [...m.keys()].filter((k) => k.startsWith(prefix)).map((name) => ({ name })), list_complete: true }),
  }
}

async function env(): Promise<Env & { SUBS: ReturnType<typeof memoryKV> }> {
  const pair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify'])
  return {
    SUBS: memoryKV(),
    VAPID_PUBLIC: b64urlEncode(new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey))),
    VAPID_PRIVATE_JWK: JSON.stringify(await crypto.subtle.exportKey('jwk', pair.privateKey)),
    ALLOWED_ORIGIN: 'https://podi-skying.github.io',
    APP_URL: 'https://podi-skying.github.io/kotoba-bridge/',
  }
}

const post = (path: string, body: unknown, origin = 'https://podi-skying.github.io') =>
  new Request(`https://kotoba-bridge-push.example.workers.dev${path}`, { method: 'POST', headers: { Origin: origin, 'Content-Type': 'application/json' }, body: JSON.stringify(body) })

describe('Worker', () => {
  it('only the app may call it (CORS allowlist)', async () => {
    const e = await env()
    const res = await handleRequest(post('/subscribe', record(), 'https://evil.example'), e)
    expect(res.status).toBe(403)
    expect(res.headers.get('Access-Control-Allow-Origin')).toBeNull()
    const pre = await handleRequest(new Request('https://x/subscribe', { method: 'OPTIONS', headers: { Origin: 'https://podi-skying.github.io' } }), e)
    expect(pre.status).toBe(204)
    expect(pre.headers.get('Access-Control-Allow-Origin')).toBe('https://podi-skying.github.io')
  })

  it('subscribe stores under a hash of the endpoint; unsubscribe deletes it', async () => {
    const e = await env()
    expect((await handleRequest(post('/subscribe', record()), e)).status).toBe(200)
    const key = await recordKey(sub.endpoint)
    expect([...e.SUBS.map.keys()]).toEqual([key])
    expect(key).not.toContain('apple')
    expect((await handleRequest(post('/unsubscribe', { endpoint: sub.endpoint }), e)).status).toBe(200)
    expect(e.SUBS.map.size).toBe(0)
  })

  it('cron sends once at the time, keeps "sent today" through a refresh, removes a dead subscription', async () => {
    const e = await env()
    await handleRequest(post('/subscribe', record()), e)
    const fetcher = vi.fn(async () => new Response(null, { status: 201 }))
    expect(await runCron(e, new Date('2026-12-15T09:30:00Z'), fetcher as unknown as typeof fetch)).toEqual({ sent: 0, removed: 0 })
    expect(await runCron(e, new Date('2026-12-15T10:00:00Z'), fetcher as unknown as typeof fetch)).toEqual({ sent: 1, removed: 0 })
    const [url, init] = fetcher.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe(sub.endpoint)
    expect((init.headers as Record<string, string>)['Content-Encoding']).toBe('aes128gcm')
    expect((init.headers as Record<string, string>).Authorization).toMatch(/^vapid t=.+, k=/)
    // The app refreshes the counts after studying: no second push today.
    await handleRequest(post('/subscribe', record()), e)
    expect(await runCron(e, new Date('2026-12-15T10:15:00Z'), fetcher as unknown as typeof fetch)).toEqual({ sent: 0, removed: 0 })
    // Next day the push service says the subscription is gone.
    await handleRequest(post('/subscribe', record({ days: [{ day: '2026-12-16', due: 2, words: [] }] })), e)
    const gone = vi.fn(async () => new Response(null, { status: 410 }))
    expect(await runCron(e, new Date('2026-12-16T10:00:00Z'), gone as unknown as typeof fetch)).toEqual({ sent: 0, removed: 1 })
    expect(e.SUBS.map.size).toBe(0)
  })
})
