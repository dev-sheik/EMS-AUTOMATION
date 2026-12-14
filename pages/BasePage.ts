import { Page, expect } from '@playwright/test';
import { Header } from '../components/Header';

export abstract class BasePage {
  readonly header: Header;

  protected constructor(protected readonly page: Page) {
    this.header = new Header(page);
  }

  abstract readonly path: string;

  async goto(): Promise<void> {
    await this.page.goto(this.path);
  }

  async expectUrl(pattern: RegExp | string): Promise<void> {
    await expect(this.page).toHaveURL(pattern);
  }
}
