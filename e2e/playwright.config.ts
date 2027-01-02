// Plays one bracket in a real browser, on a phone and on a desktop, against a local copy of the site.
//
//   npm run pages:build:preview          (local build; uses Cloudflare's published test key)
//   npx playwright test -c e2e
//
// To run the same flows against another local copy: FLOW_URL=http://127.0.0.1:5173 npx playwright test -c e2e
// Its database needs the migrations and then e2e/seed.sql, and starts new for each run.
// It must be a local database: never use a server that is bound to a remote one.
import { defineConfig, devices } from '@playwright/test'

const given = process.env.FLOW_URL
const url = given ?? 'http://127.0.0.1:8796'
const { host, hostname, port } = new URL(url)
if (!['127.0.0.1', 'localhost'].includes(hostname) || !port) {
  throw new Error('FLOW_URL must be on this computer, with a port: these flows create brackets and make picks')
}

// A new database for every run, kept out of git by .gitignore. No key is set, so the local site never
// asks Cloudflare whether a visitor is human.
const state = '.wrangler/flow-tests'
const serve = [
  `rm -rf ${state}`,
  `npx wrangler d1 migrations apply rankworld --local --persist-to ${state}`,
  `npx wrangler d1 execute rankworld --local --persist-to ${state} --file e2e/seed.sql`,
  `npx wrangler pages dev --ip 127.0.0.1 --port ${port} --persist-to ${state} --binding TURNSTILE_SECRET_KEY= --show-interactive-dev-session=false`,
].join(' && ')

const phone = { ...devices['Pixel 7'], viewport: { width: 375, height: 812 } }
const desktop = { ...devices['Desktop Chrome'], viewport: { width: 1280, height: 800 } }

const LATER = ['steady.e2e.ts', 'twice.e2e.ts']

export default defineConfig({
  testMatch: '*.e2e.ts',
  outputDir: '../.playwright-tmp',
  forbidOnly: true,
  workers: 1,
  timeout: 90_000,
  expect: { timeout: 20_000 },
  // On GitHub a failed run also keeps a report. It leaves out who made the commit and what changed.
  reporter: process.env.CI ? [['list'], ['html', { open: 'never', outputFolder: '../.playwright-report' }]] : 'list',
  captureGitInfo: { commit: false, diff: false },
  use: {
    baseURL: url,
    trace: 'retain-on-failure',
    // The browser can find the site being tested and nothing else, not even through a redirect.
    launchOptions: { args: [`--host-resolver-rules=MAP ${host} ${host}, MAP * ~NOTFOUND`] },
  },
  // LATER makes many brackets, which push the older ones off Browse, so it runs after the rest.
  projects: [
    { name: 'phone', testIgnore: LATER, use: phone },
    { name: 'desktop', testIgnore: LATER, use: desktop },
    { name: 'phone, steady', testMatch: LATER, use: phone },
    { name: 'desktop, steady', testMatch: LATER, use: desktop },
    // Safari's engine, for what depends on how a browser scrolls and taps. It doesn't know the option above.
    { name: 'phone, WebKit', testMatch: 'twice.e2e.ts', use: { ...devices['iPhone 13'], viewport: { width: 375, height: 667 }, launchOptions: {} } },
  ],
  webServer: given ? undefined : {
    command: serve,
    cwd: '..',
    url: `${url}/api/brackets`,
    timeout: 120_000,
    gracefulShutdown: { signal: 'SIGTERM', timeout: 5_000 },
    env: { CI: 'true', WRANGLER_SEND_METRICS: 'false' },
  },
})
