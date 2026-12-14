import { test, expect } from '../../../fixtures/base.fixture';
import { credentials } from '../../../config';

test.describe('Admin login', () => {
  test.beforeEach(async ({ loginPage }) => loginPage.goto());

  test('login page shows the sign-in form', async ({ loginPage }) => {
    await loginPage.expectLoaded();
    await expect(loginPage.loginId).toBeFocused();
    await expect(loginPage.signInButton).toBeDisabled();
  });

  test('admin can sign in and reach the dashboard @smoke', async ({
    loginPage,
    dashboardPage,
  }) => {
    await loginPage.login(credentials.adminLogin, credentials.adminPassword);
    await dashboardPage.expectLoaded(credentials.adminLogin);
    await expect(dashboardPage.yourAccess).toBeVisible();
    await expect(dashboardPage.serverStatus).toBeVisible();
    await expect(loginPage.header.mainMenu).toBeVisible();
  });
});
