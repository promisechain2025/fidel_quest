/* End-to-end harness for eGeez Classroom (Playwright), with the classroom
   switched ON against a LOCAL API. Three local servers, nothing external:

     api      api/scripts/devClassroom.js   in-memory store, fake demo data
     app      the kids' app (Vite dev)      VITE_API_URL -> the local API
     website  the parent site (Vite dev)    VITE_API_URL -> the local API

   VITE_API_URL is set here, for these throwaway local servers only. It is
   never set in a deploy workflow; production builds stay classroom-off.

   Run:  npm run e2e:classroom     (needs `npm ci` in api/ and website/ too) */
import { defineConfig, devices } from '@playwright/test'

const API_PORT = Number(process.env.E2E_API_PORT || 8811)
const APP_PORT = Number(process.env.E2E_APP_PORT || 5198)
const SITE_PORT = Number(process.env.E2E_SITE_PORT || 5197)
const API = `http://localhost:${API_PORT}`
const executablePath = process.env.E2E_CHROMIUM_PATH || undefined
const reuse = !process.env.CI

process.env.E2E_API_URL = API
process.env.E2E_APP_URL = `http://localhost:${APP_PORT}`
process.env.E2E_SITE_URL = `http://localhost:${SITE_PORT}`

export default defineConfig({
  testDir: './classroom',
  testMatch: '**/*.spec.js',
  outputDir: './test-results',
  // One in-memory API with one demo family: run the specs in order.
  fullyParallel: false,
  workers: 1,
  forbidOnly: Boolean(process.env.CI),
  retries: 0,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never', outputFolder: './playwright-report' }]] : 'list',
  use: { trace: 'off', screenshot: 'only-on-failure' },
  projects: [
    { name: 'chromium', use: { ...devices['Pixel 7'], launchOptions: { executablePath } } },
  ],
  webServer: [
    { command: 'node scripts/devClassroom.js', cwd: '../api', env: { PORT: String(API_PORT) }, url: `${API}/healthz`, reuseExistingServer: reuse, timeout: 60000 },
    { command: `npm run dev -- --port ${APP_PORT} --strictPort`, cwd: '..', env: { VITE_API_URL: API }, url: `http://localhost:${APP_PORT}`, reuseExistingServer: reuse, timeout: 120000 },
    { command: `npm run dev -- --port ${SITE_PORT} --strictPort`, cwd: '../website', env: { VITE_API_URL: API, VITE_APP_URL: `http://localhost:${APP_PORT}` }, url: `http://localhost:${SITE_PORT}`, reuseExistingServer: reuse, timeout: 120000 },
  ],
})
