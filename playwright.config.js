// End-to-end tests (Playwright): the built app in a real browser. Run with `npm run test:e2e`.
// Unit and integration tests stay on node --test (`npm test`, test/); these specs live in e2e/ as *.spec.js so
// node --test doesn't pick them up. The web server is a production build on its own port, so it never touches the
// dev server on 3000; each test gets a fresh browser context (empty localStorage, default designs).
import { defineConfig, devices } from '@playwright/test';

// E2E_PORT runs a second checkout's specs alongside (each needs its own server: an existing one is reused)
const PORT = Number(process.env.E2E_PORT) || 4173;

export default defineConfig({
  testDir: 'e2e',
  timeout: 60_000,
  expect: { timeout: 10_000 },
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? 'github' : 'list',
  use: {
    baseURL: `http://localhost:${PORT}`,
    trace: 'retain-on-failure',
  },
  projects: [
    { name: 'desktop', testIgnore: /screen\.spec\.js/, use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 } } },
    { name: 'wide', testMatch: /layout\.spec\.js/, use: { ...devices['Desktop Chrome'], viewport: { width: 1900, height: 1100 } } },
    { name: 'phone', testMatch: /layout\.spec\.js/, use: { ...devices['Desktop Chrome'], viewport: { width: 390, height: 844 }, hasTouch: true } },
    // an agent's view changes and load requests reach every open page, so this spec runs alone, after the others
    { name: 'screen', testMatch: /screen\.spec\.js/, dependencies: ['desktop', 'wide', 'phone'], use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 } } },
  ],
  webServer: {
    // a fresh profiles database each run (specs run in parallel against it, so they use their own names). Only node
    // and &&, so it runs in sh, cmd.exe and PowerShell alike: no rm, no VAR=value prefixes (env carries those).
    command: `node -e "require('fs').rmSync('.e2e-data', { recursive: true, force: true })" && npm run build && node server.js --production`,
    // the frame solver: none unless E2E_FRAME_URL names one (port 9 refuses), so the pages' no-solver state is what's
    // tested; the solver itself is tested by test/frame*.test.js against its container
    env: { DATA_DIR: '.e2e-data', PORT: String(PORT), FRAME_URL: process.env.E2E_FRAME_URL || 'http://127.0.0.1:9' },
    url: `http://localhost:${PORT}/api/health`,
    reuseExistingServer: !process.env.CI,
    timeout: 60_000,
  },
});
