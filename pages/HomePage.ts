import { Locator, Page, expect } from '@playwright/test';
import { DataTable } from '../components/DataTable';
import { BasePage } from './BasePage';

export class HomePage extends BasePage {
  readonly path = '/inventory.html';
  readonly title: Locator;
  readonly sortDropdown: Locator;
  readonly products: DataTable;

  constructor(page: Page) {
    super(page);
    this.title = page.getByTestId('title');
    this.sortDropdown = page.getByTestId('product-sort-container');
    this.products = new DataTable(
      page.getByTestId('inventory-list'),
      '[data-test="inventory-item"]',
    );
  }

  async expectLoaded(): Promise<void> {
    await expect(this.title).toHaveText('Products');
  }

  async addToCart(productName: string): Promise<void> {
    await this.products
      .rowByText(productName)
      .getByRole('button', { name: /add to cart/i })
      .click();
  }

  async sortBy(option: 'az' | 'za' | 'lohi' | 'hilo'): Promise<void> {
    await this.sortDropdown.selectOption(option);
  }

  async prices(): Promise<number[]> {
    const texts = await this.products.allTexts('[data-test="inventory-item-price"]');
    return texts.map((t) => parseFloat(t.replace('$', '')));
  }
}
