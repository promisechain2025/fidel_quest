/* End-to-end harness (Playwright). Starts the app's Vite dev server and
   drives a real Chromium against it. No API and no network services are
   needed for the smoke test; later classroom milestones add a local API
   (in-memory store) as a second webServer entry.

   Run:  npm run e2e            (see e2e/README.md) */
import { defineConfig, devices } from '@playwright/test'

const PORT = Number(process.env.E2E_PORT || 5199)
// Optional: a Chromium that is already on the machine (skips the download).
const executablePath = process.env.E2E_CHROMIUM_PATH || undefined

export default defineConfig({
  testDir: '.',
  testMatch: '**/*.spec.js',
  // The classroom specs need a local API and the website: e2e/classroom.config.js.
  testIgnore: ['**/classroom/**'],
  outputDir: './test-results',
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never', outputFolder: './playwright-report' }]] : 'list',
  use: {
    baseURL: `http://localhost:${PORT}`,
    trace: 'off',
    screenshot: 'only-on-failure',
  },
  projects: [
    { name: 'chromium', use: { ...devices['Pixel 7'], launchOptions: { executablePath } } },
  ],
  webServer: {
    command: `npm run dev -- --port ${PORT} --strictPort`,
    cwd: '..',
    url: `http://localhost:${PORT}`,
    reuseExistingServer: !process.env.CI,
    timeout: 120000,
  },
})
