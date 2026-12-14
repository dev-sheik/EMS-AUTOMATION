import { chromium, selectors } from '@playwright/test';
import fs from 'fs';
import path from 'path';
import { credentials, env } from '../config';
import { logger } from '../utils/logger';

export const STORAGE_STATE = path.resolve(__dirname, '../auth/storageState.json');

/** Runs once before all tests: validates config and caches an authenticated session. */
export default async function globalSetup(): Promise<void> {
  logger.info(`Starting run against "${env.name}" (${env.baseURL})`);

  if (!credentials.standardUser || !credentials.standardPassword) {
    logger.warn('Credentials not set; skipping storageState creation (copy .env.example to .env).');
    return;
  }

  selectors.setTestIdAttribute('data-test');
  fs.mkdirSync(path.dirname(STORAGE_STATE), { recursive: true });
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ baseURL: env.baseURL });
    await page.goto('/');
    await page.getByTestId('username').fill(credentials.standardUser);
    await page.getByTestId('password').fill(credentials.standardPassword);
    await page.getByTestId('login-button').click();
    await page.waitForURL('**/inventory.html');
    await page.context().storageState({ path: STORAGE_STATE });
    logger.info('Saved authenticated storageState.');
  } finally {
    await browser.close();
  }
}
