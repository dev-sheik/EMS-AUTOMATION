import { Locator, Page, expect } from '@playwright/test';
import { DataTable } from '../components/DataTable';
import { BasePage } from './BasePage';

export interface CustomerInfo {
  firstName: string;
  lastName: string;
  postalCode: string;
}

export class CheckoutPage extends BasePage {
  readonly path = '/cart.html';
  readonly cartItems: DataTable;
  readonly checkoutButton: Locator;
  readonly firstName: Locator;
  readonly lastName: Locator;
  readonly postalCode: Locator;
  readonly continueButton: Locator;
  readonly finishButton: Locator;
  readonly error: Locator;
  readonly confirmation: Locator;

  constructor(page: Page) {
    super(page);
    this.cartItems = new DataTable(page.getByTestId('cart-list'), '[data-test="inventory-item"]');
    this.checkoutButton = page.getByTestId('checkout');
    this.firstName = page.getByTestId('firstName');
    this.lastName = page.getByTestId('lastName');
    this.postalCode = page.getByTestId('postalCode');
    this.continueButton = page.getByTestId('continue');
    this.finishButton = page.getByTestId('finish');
    this.error = page.getByTestId('error');
    this.confirmation = page.getByTestId('complete-header');
  }

  async startCheckout(): Promise<void> {
    await this.checkoutButton.click();
  }

  async fillCustomer(info: CustomerInfo): Promise<void> {
    await this.firstName.fill(info.firstName);
    await this.lastName.fill(info.lastName);
    await this.postalCode.fill(info.postalCode);
    await this.continueButton.click();
  }

  async finish(): Promise<void> {
    await this.finishButton.click();
  }

  async expectOrderComplete(): Promise<void> {
    await expect(this.confirmation).toHaveText('Thank you for your order!');
  }
}
