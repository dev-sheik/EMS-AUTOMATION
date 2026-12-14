import { test, expect } from '../../../fixtures/auth.fixture';
import { randomData } from '../../../utils/randomData';
import { readJson } from '../../../utils/testData';

const products = readJson<Record<string, { name: string; price: number }>>('products.json');

test.describe('Checkout', () => {
  test('cart shows added product', async ({ homePage, checkoutPage }) => {
    await homePage.addToCart(products.backpack.name);
    await expect(homePage.header.cartBadge).toHaveText('1');
    await homePage.header.openCart();
    await expect(checkoutPage.cartItems.rowByText(products.backpack.name)).toBeVisible();
  });

  test('checkout requires customer information', async ({ homePage, checkoutPage }) => {
    await homePage.addToCart(products.bikeLight.name);
    await homePage.header.openCart();
    await checkoutPage.startCheckout();
    await checkoutPage.continueButton.click();
    await expect(checkoutPage.error).toContainText('First Name is required');
  });

  test('products can be sorted by price low to high', async ({ homePage }) => {
    await homePage.sortBy('lohi');
    const prices = await homePage.prices();
    expect(prices).toEqual([...prices].sort((a, b) => a - b));
  });

  test('completes checkout', async ({ homePage, checkoutPage }) => {
    await homePage.addToCart(products.boltTShirt.name);
    await homePage.header.openCart();
    await checkoutPage.startCheckout();
    await checkoutPage.fillCustomer(randomData.customer());
    await checkoutPage.finish();
    await checkoutPage.expectOrderComplete();
  });
});
