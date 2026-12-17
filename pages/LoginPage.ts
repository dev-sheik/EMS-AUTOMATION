import { Locator, Page, expect } from '@playwright/test';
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
    await this.fillSecret(this.password, password);
    await this.signInButton.click();
  }

  /**
   * Types a secret without it showing in the report. `fill` names its step after the value ('Fill "<password>"'), and
   * reports are published, so the value is set in the page instead (the step is just "Evaluate"). The native setter
   * plus an input event is what React listens to, so the form sees it like typing.
   */
  private async fillSecret(field: Locator, value: string): Promise<void> {
    await field.evaluate((el, v) => {
      const input = el as HTMLInputElement;
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(input, v);
      input.dispatchEvent(new Event('input', { bubbles: true }));
    }, value);
    await expect(field).not.toHaveValue('');
  }

  async expectLoaded(): Promise<void> {
    await expect(this.heading).toBeVisible();
    await expect(this.signInButton).toBeVisible();
  }
}
