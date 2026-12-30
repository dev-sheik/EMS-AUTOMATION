import { Locator, Page, expect } from '@playwright/test';
import { fillSecret } from '../utils/secret';
import { BasePage } from './BasePage';

export class LoginPage extends BasePage {
  readonly path = '/login';
  readonly heading: Locator;
  readonly loginId: Locator;
  readonly password: Locator;
  readonly signInButton: Locator;
  readonly errorMessage: Locator;

  constructor(page: Page) {
    super(page);
    this.heading = page.getByRole('heading', { name: 'Examination Management System' });
    this.loginId = page.getByLabel('Login ID');
    this.password = page.getByLabel('Password');
    this.signInButton = page.getByRole('button', { name: 'Sign in' });
    this.errorMessage = page.getByRole('alert');
  }

  async login(loginId: string, password: string): Promise<void> {
    await this.loginId.fill(loginId);
    await fillSecret(this.password, password);
    await this.signInButton.click();
  }

  async expectLoaded(): Promise<void> {
    await expect(this.heading).toBeVisible();
    await expect(this.signInButton).toBeVisible();
  }
}
