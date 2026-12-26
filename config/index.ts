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

/**
 * The first batch: the data set every module spec works on, and the batch the full flow follows from its setup to its
 * graduation (see the idempotent "ensure" rule).
 */
export const BATCH_YEAR = 2022;

/** The most batches that study at the same time: the four years of the programme. */
const MOST_BATCHES = 4;

/**
 * The batches of the data set, oldest first. A real college has every year in its classrooms at once, so by default a new
 * batch joins batch 2022 each year: 2023, 2024 and 2025. EMS_BATCHES (in .env) shortens the list to match a database that
 * holds fewer: "2022" for batch 2022 alone, "2022,2023" for the first two. They must start with 2022 and miss no year.
 */
export const BATCH_YEARS: readonly number[] = batchYears(process.env.EMS_BATCHES);

function batchYears(setting: string | undefined): number[] {
  if (!setting?.trim()) return Array.from({ length: MOST_BATCHES }, (_, i) => BATCH_YEAR + i);
  const years = setting.split(',').map((y) => Number(y.trim()));
  if (years.length > MOST_BATCHES || years.some((y, i) => y !== BATCH_YEAR + i)) {
    throw new Error(`EMS_BATCHES "${setting}" is not valid: list the batches from ${BATCH_YEAR} on, one after the other, at most ${MOST_BATCHES} (e.g. "2022,2023")`);
  }
  return years;
}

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
