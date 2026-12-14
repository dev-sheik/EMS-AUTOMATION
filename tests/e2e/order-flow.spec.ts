import { test, expect } from '../../fixtures/base.fixture';
import { credentials } from '../../config';
import { randomData } from '../../utils/randomData';
import { readCsv, readJson } from '../../utils/testData';

const products = readJson<Record<string, { name: string; price: number }>>('products.json');
const customers = readCsv('testData.csv');

test.describe('Order flow (E2E)', () => {
  for (const customer of customers) {
    test(`end-to-end order for ${customer.firstName} ${customer.lastName}`, async ({
      loginPage,
      homePage,
      checkoutPage,
    }) => {
      await test.step('Log in', async () => {
        await loginPage.goto();
        await loginPage.login(credentials.standardUser, credentials.standardPassword);
        await homePage.expectLoaded();
      });

      await test.step('Add two products', async () => {
        await homePage.addToCart(products.backpack.name);
        await homePage.addToCart(products.bikeLight.name);
        await expect(homePage.header.cartBadge).toHaveText('2');
      });

      await test.step('Checkout', async () => {
        await homePage.header.openCart();
        await expect(checkoutPage.cartItems.rows).toHaveCount(2);
        await checkoutPage.startCheckout();
        await checkoutPage.fillCustomer({
          firstName: customer.firstName,
          lastName: customer.lastName,
          postalCode: customer.postalCode || randomData.postalCode(),
        });
        await checkoutPage.finish();
      });

      await test.step('Verify confirmation', async () => {
        await checkoutPage.expectOrderComplete();
      });
    });
  }
});
