import { defineConfig, devices } from '@playwright/test'

// Checks the deployed site: npx playwright test --config playwright.live.config.ts
export default defineConfig({
  testDir: 'tests/live',
  reporter: 'list',
  timeout: 120_000, // the service worker downloads about 2 MB of audio on first visit
  use: { ...devices['iPhone 15'], baseURL: 'https://podi-skying.github.io/kotoba-bridge/', trace: 'off' },
  projects: [{ name: 'iPhone 15 (WebKit) live', use: { ...devices['iPhone 15'] } }],
})
