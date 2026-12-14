import { test, expect } from '../../fixtures/base.fixture';
import { credentials } from '../../config';

test.describe('Smoke', () => {
  test('login page is reachable', async ({ loginPage }) => {
    await loginPage.goto();
    await expect(loginPage.loginButton).toBeVisible();
  });

  test('user can log in and see products', async ({ loginPage, homePage }) => {
    await loginPage.goto();
    await loginPage.login(credentials.standardUser, credentials.standardPassword);
    await homePage.expectLoaded();
    await expect(homePage.products.rows).not.toHaveCount(0);
  });
});
