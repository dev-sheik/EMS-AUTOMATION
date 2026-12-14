import { test, expect } from '../../../fixtures/base.fixture';
import { credentials } from '../../../config';
import { readJson } from '../../../utils/testData';

interface InvalidLogin {
  username: string;
  password: string;
  error: string;
}
const users = readJson<{ invalid: InvalidLogin[]; locked: { username: string; error: string } }>(
  'users.json',
);

test.describe('Login', () => {
  test.beforeEach(async ({ loginPage }) => loginPage.goto());

  test('valid user can log in @smoke', async ({ loginPage, homePage }) => {
    await loginPage.login(credentials.standardUser, credentials.standardPassword);
    await homePage.expectLoaded();
  });

  for (const data of users.invalid) {
    test(`rejects invalid credentials: "${data.username}" / "${data.password}"`, async ({
      loginPage,
    }) => {
      await loginPage.login(data.username, data.password);
      await loginPage.expectError(data.error);
    });
  }

  test('locked-out user is blocked', async ({ loginPage }) => {
    await loginPage.login(users.locked.username, credentials.standardPassword);
    await loginPage.expectError(users.locked.error);
  });

  test('user can log out', async ({ loginPage, homePage }) => {
    await loginPage.login(credentials.standardUser, credentials.standardPassword);
    await homePage.expectLoaded();
    await homePage.header.logout();
    await expect(loginPage.loginButton).toBeVisible();
  });
});
