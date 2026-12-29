import { defineConfig, devices } from '@playwright/test';
import { CLASS_SIZE, env } from './config';

const isCI = !!process.env.CI;

export default defineConfig({
  testDir: './tests',
  outputDir: './test-results',
  globalSetup: require.resolve('./global/global-setup'),
  globalTeardown: require.resolve('./global/global-teardown'),

  // Modules share one EMS data set (batch 2022), so tests run one at a time, in order.
  fullyParallel: false,
  forbidOnly: isCI,
  retries: isCI ? 2 : 0,
  workers: 1,
  // Actions run at human speed (SLOW_MO), so a test needs far more time than a fast robot would.
  // With full classes one test may check a whole exam of 800 students.
  timeout: CLASS_SIZE > 0 ? 1_200_000 : 240_000,
  expect: { timeout: env.timeouts.expect },

  reporter: [
    ['list'],
    ['html', { outputFolder: 'reports/playwright-report', open: 'never' }],
    ['allure-playwright', { resultsDir: 'reports/allure-results' }],
    ['junit', { outputFile: 'reports/junit.xml' }],
    // Read by scripts/send-report-email.mjs for the pass/fail summary.
    ['json', { outputFile: 'reports/results.json' }],
    ...(isCI ? ([['github']] as const) : []),
    // Last: once the run is over, publishes the report to Surge and emails it (REPORT_SHARE=false turns it off).
    ['./reporters/share-report.ts'],
  ],

  use: {
    baseURL: env.baseURL,
    actionTimeout: env.timeouts.action,
    navigationTimeout: env.timeouts.navigation,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    // Tests with their own window (smoke, login) get Playwright's video; the shared window is recorded in
    // fixtures/auth.fixture.ts. RECORD_VIDEO=false keeps videos of failures only.
    video: process.env.RECORD_VIDEO === 'false' ? 'retain-on-failure' : 'on',
    ignoreHTTPSErrors: true,
    // One visible browser, slowed down like a person. HEADLESS=true and SLOW_MO=0 give a fast silent run.
    headless: isCI || process.env.HEADLESS === 'true',
    launchOptions: {
      slowMo: Number(process.env.SLOW_MO ?? 700),
    },
  },

  projects: [
    {
      name: 'smoke',
      testDir: './tests/smoke',
      use: { ...devices['Desktop Chrome'] },
    },
    {
      name: 'ui-chromium',
      testDir: './tests/ui',
      use: { ...devices['Desktop Chrome'] },
    },
    {
      name: 'ui-firefox',
      testDir: './tests/ui',
      use: { ...devices['Desktop Firefox'] },
    },
    {
      name: 'ui-webkit',
      testDir: './tests/ui',
      use: { ...devices['Desktop Safari'] },
    },
    ...['setup', 'exam-preparation', 'results', 'reports', 'full-flow'].map((name) => ({
      name,
      testDir: `./tests/${name}`,
      // One full-flow test is a whole module or semester with its prerequisites re-checked, at human speed.
      ...(name === 'full-flow' ? { timeout: 3_600_000 } : {}),
      // A trace of an hour-long exam grows to gigabytes and slows the browser; the full flow keeps its screenshots.
      use: { ...devices['Desktop Chrome'], ...(name === 'full-flow' ? { trace: 'off' as const } : {}) },
    })),
  ],
});
