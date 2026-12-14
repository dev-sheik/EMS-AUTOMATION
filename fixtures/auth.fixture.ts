import { credentials } from '../config';
import { test as base, expect } from './base.fixture';

/**
 * Every test starts signed in as the administrator, on the dashboard.
 * Each test signs in itself through the real page: the EMS refresh session is single-use,
 * so a saved browser session cannot be shared between tests.
 */
export const test = base.extend({
  dashboardPage: async ({ loginPage, dashboardPage }, use) => {
    await loginPage.goto();
    await loginPage.login(credentials.adminLogin, credentials.adminPassword);
    await dashboardPage.expectLoaded(credentials.adminLogin);
    await use(dashboardPage);
  },
});

export { expect };
