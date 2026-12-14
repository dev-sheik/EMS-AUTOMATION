import { Locator, Page, expect } from '@playwright/test';
import { BasePage } from './BasePage';

export class DashboardPage extends BasePage {
  readonly path = '/';
  readonly welcome: Locator;
  readonly signedInAs: Locator;
  readonly yourAccess: Locator;
  readonly serverStatus: Locator;

  constructor(page: Page) {
    super(page);
    this.welcome = page.getByRole('heading', { name: /^Welcome, / });
    this.signedInAs = page.getByText(/^Signed in as /);
    this.yourAccess = page.getByRole('heading', { name: 'Your access' });
    this.serverStatus = page.getByRole('heading', { name: 'Server status' });
  }

  async expectLoaded(loginId: string): Promise<void> {
    await expect(this.page).toHaveURL(/\/$/);
    await expect(this.welcome).toBeVisible();
    await expect(this.signedInAs).toHaveText(`Signed in as ${loginId}.`);
  }
}
