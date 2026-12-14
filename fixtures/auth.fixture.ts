import { Page } from '@playwright/test';
import { credentials, env } from '../config';
import { DashboardPage } from '../pages/DashboardPage';
import { LoginPage } from '../pages/LoginPage';
import { test as base, expect } from './base.fixture';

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

  // The shared window has no per-test screenshot, so keep one when a test fails.
  keepEvidence: [
    async ({ page }, use, testInfo) => {
      await use();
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
