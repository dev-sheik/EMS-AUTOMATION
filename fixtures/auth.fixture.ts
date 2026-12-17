import { Page } from '@playwright/test';
import { credentials, env } from '../config';
import { DashboardPage } from '../pages/DashboardPage';
import { LoginPage } from '../pages/LoginPage';
import { test as base, expect } from './base.fixture';

/** Every test is recorded as a video unless RECORD_VIDEO=false. */
const RECORD_VIDEO = process.env.RECORD_VIDEO !== 'false';

/**
 * One browser, one window and one sign-in for the whole run.
 * The window is opened and the administrator signs in once per worker; every test then reuses
 * that same page, like a person working through the app without closing it between tasks.
 * (EMS refresh sessions are single-use, so sharing is done by reusing the page, not by saving
 * cookies for other windows.)
 */
export const test = base.extend<{ keepEvidence: void }, { sharedPage: Page }>({
  sharedPage: [
    async ({ browser }, use) => {
      const context = await browser.newContext({
        baseURL: env.baseURL,
        viewport: { width: 1440, height: 900 },
        ignoreHTTPSErrors: true,
      });
      const page = await context.newPage();
      page.setDefaultTimeout(env.timeouts.action);
      page.setDefaultNavigationTimeout(env.timeouts.navigation);

      const loginPage = new LoginPage(page);
      await loginPage.goto();
      await loginPage.login(credentials.adminLogin, credentials.adminPassword);
      await new DashboardPage(page).expectLoaded(credentials.adminLogin);

      await use(page);
      await context.close();
    },
    { scope: 'worker' },
  ],

  page: async ({ sharedPage }, use) => {
    await use(sharedPage);
  },

  // The shared window is opened by hand, so Playwright's own `video` setting does not apply to it: record each test
  // with the page's screencast and attach it as "video" (the HTML report's Videos section). Also keep a screenshot
  // when a test fails. No `size` is given: the browser's frames are at most ~800 px wide, and a larger size only puts
  // them in a corner of a grey canvas; left out, the video takes the frames' own size and the page fills it.
  keepEvidence: [
    async ({ page }, use, testInfo) => {
      const videoPath = testInfo.outputPath('video.webm');
      const recording = RECORD_VIDEO ? await page.screencast.start({ path: videoPath }).then(() => true, () => false) : false;
      await use();
      // A crashed page cannot hand over its video; the test's own failure is what matters then.
      if (recording && (await page.screencast.stop().then(() => true, () => false))) {
        await testInfo.attach('video', { path: videoPath, contentType: 'video/webm' });
      }
      if (testInfo.status !== testInfo.expectedStatus) {
        await testInfo.attach('screenshot-on-failure', {
          body: await page.screenshot(),
          contentType: 'image/png',
        });
      }
    },
    { auto: true },
  ],
});

export { expect };
