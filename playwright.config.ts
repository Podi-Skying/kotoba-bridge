import { defineConfig, devices } from '@playwright/test'

export default defineConfig({
  testDir: 'tests/e2e',
  fullyParallel: false,
  retries: 0,
  reporter: 'list',
  use: {
    ...devices['iPhone 15'],
    baseURL: 'http://localhost:4173/',
    trace: 'off',
  },
  projects: [{ name: 'iPhone 15 (WebKit)', use: { ...devices['iPhone 15'] } }],
  webServer: {
    command: 'npm run build && npm run preview',
    url: 'http://localhost:4173/',
    reuseExistingServer: false,
    timeout: 180_000,
  },
})
