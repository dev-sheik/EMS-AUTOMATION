import * as dotenv from 'dotenv';
import path from 'path';
import { devConfig } from './env.dev';
import { qaConfig } from './env.qa';
import { stagingConfig } from './env.staging';
import { EnvConfig } from './types';

dotenv.config({ path: path.resolve(__dirname, '../.env') });

const configs: Record<string, EnvConfig> = {
  dev: devConfig,
  qa: qaConfig,
  staging: stagingConfig,
};

const envName = process.env.TEST_ENV ?? 'qa';
if (!configs[envName]) {
  throw new Error(`Unknown TEST_ENV "${envName}". Valid: ${Object.keys(configs).join(', ')}`);
}

const base = configs[envName];

export const env: EnvConfig = {
  ...base,
  baseURL: process.env.EMS_BASE_URL || base.baseURL,
  apiURL: process.env.EMS_API_URL || base.apiURL,
};

/** Fixed batch year used by every automated data set (see the idempotent "ensure" rule). */
export const BATCH_YEAR = 2022;

/**
 * Secrets come only from environment variables, never from source. The shared dev server (TEST_ENV=dev) has its own
 * admin password, ADMIN_PASSWORD_DEV, so a local password is never tried there (5 wrong tries lock the account).
 */
export const PASSWORD_VARIABLE = envName === 'dev' ? 'ADMIN_PASSWORD_DEV' : 'ADMIN_PASSWORD';
export const credentials = {
  adminLogin: (envName === 'dev' ? process.env.ADMIN_LOGIN_DEV : undefined) || process.env.ADMIN_LOGIN || 'admin',
  adminPassword: process.env[PASSWORD_VARIABLE] ?? '',
  apiToken: process.env.API_TOKEN ?? '',
};
