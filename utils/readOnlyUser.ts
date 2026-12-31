import { Page, expect } from '@playwright/test';
import { env } from '../config';
import { DashboardPage } from '../pages/DashboardPage';
import { LoginPage } from '../pages/LoginPage';
import { UserPrivilegesPage } from '../pages/setup/UserPrivilegesPage';
import { type OverrideData, READ_ONLY_USER } from '../test-data/setup/user-privileges.data';

/**
 * Runs `look` in a second window, signed in as a user whose role only reads Setup (owner, 2026-12-30: the one exception to
 * the single login). The administrator, in the first window, switches the account on with a new random password that is
 * never kept, and switches it off again at the end, whatever happened. `overrides` change what the role gives for this visit
 * only (a module denied, or one opened further).
 */
export async function asReadOnlyUser(admin: Page, look: (page: Page) => Promise<void>, overrides: readonly OverrideData[] = []): Promise<void> {
  const users = new UserPrivilegesPage(admin);
  const browser = admin.context().browser();
  if (!browser) throw new Error('the second window needs the browser of the first');
  const password = users.throwawayPassword();
  try {
    await users.activate(READ_ONLY_USER, password, overrides);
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

/**
 * What the server answers when the signed-in user of `page` calls it directly, past the screen: hiding a button is not enough,
 * the server must refuse the call too (403). The call carries the same sign-in as the screen's own calls.
 */
export async function serverAnswer(page: Page, method: 'GET' | 'POST', path: string, data?: object): Promise<number> {
  const own = page.waitForRequest((r) => r.url().includes('/api/') && r.headers().authorization !== undefined);
  // A screen the role always reads: a "No access" page makes no call of its own.
  await page.goto('/setup/programmes-branches');
  const authorization = (await (await own).allHeaders()).authorization as string;
  const answer = await page.request.fetch(path, { method, headers: { authorization }, ...(data && { data }) });
  return answer.status();
}
