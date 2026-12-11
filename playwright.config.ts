import { defineConfig } from '@playwright/test';

// Browser tests for the public site. See docs/E2E.md.
const local = process.env.E2E_LOCAL === '1';
// Local server by default (scripts/local-test.sh starts it). The live site is
// refused unless E2E_ALLOW_PROD=1, so tests never spend production CPU by accident.
const baseURL = process.env.E2E_BASE_URL || 'http://localhost:3100';
if (/(^|\/\/)pricetracker-au\.vercel\.app/i.test(baseURL) && process.env.E2E_ALLOW_PROD !== '1') {
  throw new Error('Refusing to run browser tests against production. Use scripts/local-test.sh e2e (see docs/RELEASE.md).');
}
const out = 'node_modules/.cache/pricetracker-e2e';

const use = {
  baseURL,
  navigationTimeout: 45_000,
  reducedMotion: 'reduce' as const,
  launchOptions: {
    // On CI (E2E_CHROME unset) Playwright's own Chromium is used instead.
    executablePath: process.env.E2E_CHROME || (process.env.CI ? undefined : '/usr/bin/google-chrome'),
    args: ['--no-sandbox']
  },
  trace: 'retain-on-failure' as const,
  screenshot: 'only-on-failure' as const
};

export default defineConfig({
  testDir: 'e2e',
  outputDir: `${out}/results`,
  timeout: 90_000,
  expect: { timeout: 10_000 },
  fullyParallel: true,
  workers: process.env.CI ? 2 : 4,
  retries: 1,
  reporter: [['list'], ['html', { open: 'never', outputFolder: `${out}/report` }]],
  use,
  webServer: local
    ? {
        command: 'npm run build && npm run start -- -p 3100',
        url: baseURL,
        timeout: 300_000,
        reuseExistingServer: !process.env.CI
      }
    : undefined,
  projects: [
    // Secret-free visitor tests: run against a local build with no login and no demo session.
    { name: 'visitor-mobile', testMatch: /visitor\.spec\.ts/, use: { viewport: { width: 390, height: 844 } } },
    { name: 'visitor-desktop', testMatch: /visitor\.spec\.ts/, use: { viewport: { width: 1280, height: 900 } } },
    // One sign-in to the sample list per run (the sign-in is rate limited).
    { name: 'setup', testMatch: /sample\.setup\.ts/, use: { viewport: { width: 1280, height: 900 } } },
    {
      name: 'mobile',
      testIgnore: [/\.setup\.ts/, /visitor\.spec\.ts/],
      dependencies: ['setup'],
      use: { viewport: { width: 390, height: 844 } }
    },
    {
      name: 'desktop',
      testIgnore: [/\.setup\.ts/, /visitor\.spec\.ts/],
      dependencies: ['setup'],
      use: { viewport: { width: 1280, height: 900 } }
    }
  ]
});
