import { Page, expect } from '@playwright/test';
import { Header } from '../components/Header';

export abstract class BasePage {
  readonly header: Header;

  protected constructor(readonly page: Page) {
    this.header = new Header(page);
  }

  abstract readonly path: string;

  async goto(): Promise<void> {
    await this.page.goto(this.path);
  }

  /**
   * The app now shows a refusal beside the field it is about (a role=alert line), or in the box at the top when no
   * field fits, so look for the wording in any alert on the screen.
   */
  async expectRefusal(text: string | RegExp): Promise<void> {
    await expect(this.page.getByRole('alert').filter({ hasText: text }).first()).toBeVisible();
  }

  async expectUrl(pattern: RegExp | string): Promise<void> {
    await expect(this.page).toHaveURL(pattern);
  }
}
