import { defineConfig, devices } from '@playwright/test'

// BASE_PATH=/kotoba-bridge/ npm run test:e2e checks the GitHub Pages sub-path build.
const base = process.env.BASE_PATH ?? '/'

export default defineConfig({
  testDir: 'tests/e2e',
  fullyParallel: false,
  retries: 0,
  reporter: 'list',
  use: {
    ...devices['iPhone 15'],
    baseURL: `http://localhost:4173${base}`,
    trace: 'off',
  },
  projects: [{ name: 'iPhone 15 (WebKit)', use: { ...devices['iPhone 15'] } }],
  webServer: {
    command: 'npm run build && npm run preview',
    url: `http://localhost:4173${base}`,
    reuseExistingServer: false,
    timeout: 180_000,
  },
})
