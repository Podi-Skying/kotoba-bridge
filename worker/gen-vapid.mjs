// Makes the VAPID key pair once. The private key goes to .vapid.json
// (git-ignored) and from there only into `wrangler secret put`.
// Prints only the public key.
import { existsSync, writeFileSync } from 'node:fs'

const file = new URL('./.vapid.json', import.meta.url)
if (existsSync(file)) {
  console.error('.vapid.json already exists; not replacing it (existing subscriptions depend on it).')
  process.exit(1)
}
const pair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify'])
const priv = await crypto.subtle.exportKey('jwk', pair.privateKey)
const pub = Buffer.from(await crypto.subtle.exportKey('raw', pair.publicKey)).toString('base64url')
writeFileSync(file, JSON.stringify({ publicKey: pub, privateJwk: priv }), { mode: 0o600 })
console.log(pub)
