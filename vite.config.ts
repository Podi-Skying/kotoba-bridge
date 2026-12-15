import { defineConfig } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'

// Hosting is not decided yet. Set BASE_PATH when the app is served from a
// sub-path, e.g. BASE_PATH=/kotoba-bridge/ for GitHub Pages. Default is "/".
const base = process.env.BASE_PATH ?? '/'

export default defineConfig({
  base,
  plugins: [
    VitePWA({
      registerType: 'autoUpdate',
      injectRegister: 'auto',
      includeAssets: ['apple-touch-icon.png', 'favicon.svg'],
      manifest: {
        name: 'ことばブリッジ',
        short_name: 'ことば',
        description: '日本語で学ぶ中国語の単語カード',
        lang: 'ja',
        start_url: base,
        scope: base,
        display: 'standalone',
        orientation: 'portrait',
        background_color: '#6b4426',
        theme_color: '#6b4426',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icon-512-maskable.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        // Cache everything the app needs so it works fully offline.
        // mp3: pre-made pronunciation clips in public/audio/zh/.
        globPatterns: ['**/*.{js,css,html,json,png,svg,woff2,mp3,webp}'],
        // The 「単語を追加」 libraries (1.4 MB) are cached on first use instead.
        globIgnores: ['**/autoFillLibs-*.js'],
        runtimeCaching: [
          {
            urlPattern: /\/assets\/autoFillLibs-[\w-]+\.js$/,
            handler: 'CacheFirst',
            options: { cacheName: 'kb-autofill', expiration: { maxEntries: 2 } },
          },
        ],
        navigateFallback: 'index.html',
        // Calendar reminders are real files for iPhone Calendar, not app pages.
        navigateFallbackDenylist: [/\/calendar\//],
        // そら's daily reminder (Web Push): public/push-sw.js.
        importScripts: ['push-sw.js'],
      },
    }),
  ],
  test: {
    include: ['tests/unit/**/*.test.ts'],
  },
})
