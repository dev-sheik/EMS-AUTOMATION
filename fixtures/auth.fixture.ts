import fs from 'fs';
import { STORAGE_STATE } from '../global/global-setup';
import { test as base, expect } from './base.fixture';

/**
 * Every test starts already logged in by reusing the session saved in
 * global-setup, then lands on the inventory page.
 */
export const test = base.extend({
  storageState: async ({}, use) => {
    await use(fs.existsSync(STORAGE_STATE) ? STORAGE_STATE : { cookies: [], origins: [] });
  },
  homePage: async ({ homePage }, use) => {
    await homePage.goto();
    await homePage.expectLoaded();
    await use(homePage);
  },
});

export { expect };
