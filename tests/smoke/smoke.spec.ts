import { test, expect } from '../../fixtures/base.fixture';
import { credentials } from '../../config';

test.describe('Smoke', () => {
  test('login page is reachable', async ({ loginPage }) => {
    await loginPage.goto();
    await loginPage.expectLoaded();
  });

  test('admin can sign in', async ({ loginPage, dashboardPage }) => {
    await loginPage.goto();
    await loginPage.login(credentials.adminLogin, credentials.adminPassword);
    await dashboardPage.expectLoaded(credentials.adminLogin);
    await expect(loginPage.header.signOutButton).toBeVisible();
  });
});
