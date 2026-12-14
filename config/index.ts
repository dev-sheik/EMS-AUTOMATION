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

/** Secrets come only from environment variables, never from source. */
export const credentials = {
  adminLogin: process.env.ADMIN_LOGIN || 'admin',
  adminPassword: process.env.ADMIN_PASSWORD ?? '',
  apiToken: process.env.API_TOKEN ?? '',
};
