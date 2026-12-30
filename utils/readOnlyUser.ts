import { Page, expect } from '@playwright/test';
import { env } from '../config';
import { DashboardPage } from '../pages/DashboardPage';
import { LoginPage } from '../pages/LoginPage';
import { UserPrivilegesPage } from '../pages/setup/UserPrivilegesPage';
import { READ_ONLY_USER } from '../test-data/setup/user-privileges.data';

/**
 * Runs `look` in a second window, signed in as a user whose role only reads Setup (owner, 2026-12-30: the one exception to
 * the single login). The administrator, in the first window, switches the account on with a new random password that is
 * never kept, and switches it off again at the end, whatever happened.
 */
export async function asReadOnlyUser(admin: Page, look: (page: Page) => Promise<void>): Promise<void> {
  const users = new UserPrivilegesPage(admin);
  const browser = admin.context().browser();
  if (!browser) throw new Error('the second window needs the browser of the first');
  const password = users.throwawayPassword();
  try {
    await users.activate(READ_ONLY_USER, password);
    const context = await browser.newContext({ baseURL: env.baseURL, viewport: { width: 1440, height: 900 }, ignoreHTTPSErrors: true });
    try {
      const page = await context.newPage();
      page.setDefaultTimeout(env.timeouts.action);
      page.setDefaultNavigationTimeout(env.timeouts.navigation);
      const login = new LoginPage(page);
      await login.goto();
      await login.login(READ_ONLY_USER.loginId, password);
      await new DashboardPage(page).expectLoaded(READ_ONLY_USER.loginId);
      await look(page);
    } finally {
      await context.close();
    }
  } finally {
    await users.restoreUser(READ_ONLY_USER);
  }
  await expect(users.userButton(READ_ONLY_USER.loginId)).toContainText('Inactive');
}
