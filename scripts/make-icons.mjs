// Renders the PNG icons the PWA manifest and iOS need (180, 192, 512, maskable).
// Source: public/art/icon-source.png (square, at least 1024 px) when it exists,
// otherwise the placeholder public/favicon.svg.
// Run: npm run icons (needs Playwright's Chromium: npx playwright install chromium)
import { chromium } from '@playwright/test'
import { existsSync } from 'node:fs'
import { readFile } from 'node:fs/promises'

const artUrl = new URL('../public/art/icon-source.png', import.meta.url)
const art = existsSync(artUrl) ? `data:image/png;base64,${(await readFile(artUrl)).toString('base64')}` : null
const svg = art ? null : await readFile(new URL('../public/favicon.svg', import.meta.url), 'utf8')
console.log(art ? 'Using public/art/icon-source.png' : 'No public/art/icon-source.png yet: using the placeholder favicon.svg')
const artwork = (inner) =>
  art
    ? `<img src="${art}" style="display:block;width:${inner}px;height:${inner}px;object-fit:cover">`
    : svg.replace('<svg ', `<svg width="${inner}" height="${inner}" `)
const browser = await chromium.launch()
const page = await browser.newPage()

async function render(file, size, padding = 0) {
  await page.setViewportSize({ width: size, height: size })
  const inner = size - padding * 2
  await page.setContent(
    `<html><body style="margin:0;background:#6b4426">
       <div style="padding:${padding}px;width:${inner}px;height:${inner}px">${artwork(inner)}</div>
     </body></html>`,
  )
  await page.screenshot({ path: new URL(`../public/${file}`, import.meta.url).pathname, omitBackground: false })
}

await render('apple-touch-icon.png', 180)
await render('icon-192.png', 192)
await render('icon-512.png', 512)
await render('icon-512-maskable.png', 512, 52) // keep artwork inside the maskable safe zone
await browser.close()
console.log('icons written')
